# TEST SCRIPT, local development databases only. It inserts a super_admin row directly into the DB.
"""B8 end-to-end check: session resources, task edit/delete, announcements + comments.

Needs the API running (API_BASE, default http://127.0.0.1:8000). Creates throwaway accounts
(zz_b8_*) directly in the database and via the API. Nothing is deleted at the end.
Run from backend/:  python scripts/b8_check.py
"""
import io
import os
import secrets
import sys
import zipfile
from datetime import datetime, timedelta, timezone

import httpx

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
results: list[tuple[str, bool, str]] = []
PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 64
PDF = b"%PDF-1.4\n" + b"0" * 64


def check(name, ok, detail=""):
    results.append((name, bool(ok), str(detail)))


def zip_bytes():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("a.txt", "hi")
    return buf.getvalue()


LOCAL_HOSTS = {"localhost", "127.0.0.1"}


def refuse_unless_local() -> None:
    """Runs before any API call or DB access. Never prints the DB URL or credentials."""
    from urllib.parse import urlparse

    from sqlalchemy.engine import make_url

    from database import DATABASE_URL

    if urlparse(BASE).hostname not in LOCAL_HOSTS:
        print("REFUSED: API base URL host is not localhost/127.0.0.1.")
        sys.exit(1)
    if make_url(DATABASE_URL).host not in LOCAL_HOSTS:
        print("REFUSED: database host is not localhost/127.0.0.1.")
        sys.exit(1)


def main() -> int:
    refuse_unless_local()
    from database import SessionLocal
    from models import Role, User
    from security import hash_password

    tag = secrets.token_hex(3)
    pw = os.environ.get("B8_PASSWORD") or "Zz-B8-" + secrets.token_urlsafe(12)
    emails = {n: f"zz_b8_{n}_{tag}@test.com" for n in ("sa", "admin", "stu1", "stu2")}

    db = SessionLocal()
    sa_role = db.query(Role).filter(Role.name == "super_admin").one()
    db.add(User(full_name="Zz B8 SuperAdmin", primary_email=emails["sa"], hashed_password=hash_password(pw), role_id=sa_role.id))
    db.commit()
    db.close()

    c = httpx.Client(base_url=BASE, timeout=20)

    def login(email):
        r = c.post("/auth/login", data={"username": email, "password": pw})
        assert r.status_code == 200, f"login {email}: {r.status_code} {r.text}"
        return {"Authorization": "Bearer " + r.json()["access_token"]}

    sa = login(emails["sa"])
    ids = {}
    for n in ("admin", "stu1", "stu2"):
        r = c.post("/auth/signup", json={"full_name": f"Zz B8 {n}", "primary_email": emails[n], "password": pw})
        assert r.status_code == 201, r.text
        ids[n] = r.json()["id"]
    r = c.patch(f"/users/{ids['admin']}/role", headers=sa, json={"role": "admin"})
    assert r.status_code == 200, r.text
    admin, s1, s2 = login(emails["admin"]), login(emails["stu1"]), login(emails["stu2"])
    for h in (s1, s2):
        roll = "".join(secrets.choice("0123456789") for _ in range(11))
        c.patch("/auth/me", headers=h, json={"phone": "03001234567", "roll_number": roll})

    now = datetime.now(timezone.utc)
    ev = c.post("/events/standalone", headers=sa, json={
        "event": {"title": "ZZ B8 event"},
        "session": {"title": "ZZ B8 session", "starts_at": (now + timedelta(days=3)).isoformat(),
                    "ends_at": (now + timedelta(days=3, hours=2)).isoformat()}}).json()
    event_id = ev["id"]
    assert c.post(f"/events/{event_id}/publish", headers=sa).status_code == 200
    sid = c.get(f"/events/{event_id}/sessions", headers=sa).json()[0]["id"]
    reg = c.post(f"/registrations/sessions/{sid}", headers=s1, json={"answers": {}})
    assert reg.status_code == 201 and reg.json()["status"] == "CONFIRMED", reg.text
    print(f"setup: event {event_id}, session {sid}, accounts {list(emails.values())}")

    roles = {"guest": {}, "stu_unreg": s2, "stu_member": s1, "admin": admin, "super_admin": sa}
    missing = 2_000_000_000

    def code(method, path, who, **kw):
        return c.request(method, path, headers=roles[who], **kw).status_code

    # ---------- A) resources ----------
    link = {"title": "ZZ Slides link", "url": "https://example.com/slides"}
    for who, want in (("guest", 401), ("stu_member", 403), ("stu_unreg", 403)):
        check(f"POST resources as {who} -> {want}", code("POST", f"/sessions/{sid}/resources", who, json=link) == want)
    check("POST resources unknown session (admin) -> 404", code("POST", f"/sessions/{missing}/resources", "admin", json=link) == 404)
    r = c.post(f"/sessions/{sid}/resources", headers=admin, json=link)
    check("POST link as admin -> 201", r.status_code == 201 and r.json()["kind"] == "link", r.text)
    link_id = r.json()["id"]
    r = c.post(f"/sessions/{sid}/resources", headers=sa, json={**link, "title": "ZZ SA link"})
    check("POST link as super_admin -> 201", r.status_code == 201, r.text)
    for bad_url in ("javascript:alert(1)", "data:text/html,x", "ftp://x.com/a", "example.com", "https://"):
        r = c.post(f"/sessions/{sid}/resources", headers=admin, json={"title": "ZZ bad url", "url": bad_url})
        check(f"link url {bad_url!r} rejected (422)", r.status_code == 422, r.status_code)
    r = c.post(f"/sessions/{sid}/resources", headers=admin, json={"title": "ab", "url": "https://x.com"})
    check("title too short -> 422", r.status_code == 422)
    r = c.post(f"/sessions/{sid}/resources", headers=admin, json={"title": "x" * 121, "url": "https://x.com"})
    check("title too long -> 422", r.status_code == 422)
    r = c.post(f"/sessions/{sid}/resources", headers=admin, json={"title": "ZZ long", "url": "https://x.com/" + "a" * 500})
    check("url > 500 -> 422", r.status_code == 422)

    def upload(name, data, title="ZZ upload", who=admin):
        return c.post(f"/sessions/{sid}/resources", headers=who, data={"title": title}, files={"file": (name, data, "application/octet-stream")})

    r = upload("notes.pdf", PDF)
    check("upload pdf as admin -> 201", r.status_code == 201 and r.json()["kind"] == "file", r.text)
    file_id = r.json()["id"]
    out = r.json()
    check("response has no file_path / server filename", "file_path" not in out and out["original_filename"] == "notes.pdf", out)
    check("upload as student -> 403", upload("a.pdf", PDF, who=s1).status_code == 403)
    check("upload as guest -> 401", upload("a.pdf", PDF, who={}).status_code == 401)
    check("wrong extension .exe -> 400", upload("evil.exe", b"MZ" + b"0" * 50).status_code == 400)
    check("wrong extension .html -> 400", upload("x.html", b"<script>").status_code == 400)
    check("no extension -> 400", upload("noext", PDF).status_code == 400)
    check("ext/content mismatch (.png holding exe) -> 400", upload("fake.png", b"MZ" + b"0" * 50).status_code == 400)
    check("oversize (10MB+1) -> 400", upload("big.pdf", PDF + b"0" * (10 * 1024 * 1024)).status_code == 400)
    r = upload("../../../../evil.pdf", PDF)
    check("path-traversal filename is neutralised (stored under random name)", r.status_code == 201 and r.json()["original_filename"] == "evil.pdf", r.text)
    trav_id = r.json()["id"]
    r = upload("..\\..\\win.pdf", PDF)
    check("backslash traversal filename neutralised", r.status_code == 201 and r.json()["original_filename"] == "win.pdf", r.text)
    win_id = r.json()["id"]
    check("png ok", upload("p.png", PNG).status_code == 201)
    check("jpg ok", upload("p.jpg", b"\xff\xd8\xff\xe0" + b"0" * 30).status_code == 201)
    for ext in ("pptx", "docx", "zip"):
        check(f"{ext} ok", upload(f"f.{ext}", zip_bytes()).status_code == 201)
    check("upload without title -> 422", c.post(f"/sessions/{sid}/resources", headers=admin, files={"file": ("a.pdf", PDF)}).status_code == 422)
    r = c.request("POST", f"/sessions/{sid}/resources", headers={**admin, "Content-Type": "text/plain"}, content=b"x")
    check("unsupported content type -> 415", r.status_code == 415, r.status_code)

    check("GET resources guest -> 401", code("GET", f"/sessions/{sid}/resources", "guest") == 401)
    check("GET resources unregistered student -> 404", code("GET", f"/sessions/{sid}/resources", "stu_unreg") == 404)
    for who in ("stu_member", "admin", "super_admin"):
        r = c.get(f"/sessions/{sid}/resources", headers=roles[who])
        check(f"GET resources {who} -> 200 with items", r.status_code == 200 and len(r.json()) >= 3, r.status_code)
    check("GET resources unknown session (admin) -> 404", code("GET", f"/sessions/{missing}/resources", "admin") == 404)

    check("file download guest -> 401", code("GET", f"/resources/{file_id}/file", "guest") == 401)
    check("file download unregistered student -> 404", code("GET", f"/resources/{file_id}/file", "stu_unreg") == 404)
    for who in ("stu_member", "admin", "super_admin"):
        r = c.get(f"/resources/{file_id}/file", headers=roles[who])
        check(f"file download {who} -> 200 same bytes", r.status_code == 200 and r.content == PDF and "attachment" in r.headers.get("content-disposition", ""), r.status_code)
    check("file download of a link resource -> 404", code("GET", f"/resources/{link_id}/file", "admin") == 404)
    check("file download unknown id -> 404", code("GET", f"/resources/{missing}/file", "admin") == 404)
    for p in ("/uploads/resources/x.pdf", "/static/resources/x.pdf"):
        check(f"no static mount {p}", c.get(p).status_code == 404)
    stored_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "uploads", "resources")
    before = set(os.listdir(stored_dir))
    check("stored files use random names (no original names)", not any(n in before for n in ("notes.pdf", "evil.pdf", "win.pdf")), sorted(before)[:3])

    check("DELETE resource guest -> 401", code("DELETE", f"/resources/{trav_id}", "guest") == 401)
    check("DELETE resource member student -> 403", code("DELETE", f"/resources/{trav_id}", "stu_member") == 403)
    check("DELETE resource unregistered student -> 403", code("DELETE", f"/resources/{trav_id}", "stu_unreg") == 403)
    check("DELETE resource unknown (admin) -> 404", code("DELETE", f"/resources/{missing}", "admin") == 404)
    check("DELETE resource as admin -> 200", code("DELETE", f"/resources/{trav_id}", "admin") == 200)
    after = set(os.listdir(stored_dir))
    check("DELETE removed the file from disk", len(before - after) == 1, f"removed {len(before - after)}")
    check("DELETE resource as super_admin -> 200", code("DELETE", f"/resources/{win_id}", "super_admin") == 200)
    check("deleted resource download -> 404", code("GET", f"/resources/{trav_id}/file", "admin") == 404)

    # ---------- B) tasks ----------
    dl = (now + timedelta(days=2)).isoformat()
    t = {"title": "ZZ task", "description": "d", "deadline": dl}
    r = c.post(f"/sessions/{sid}/assignments", headers=admin, json=t)
    check("create task as admin -> 201/200", r.status_code in (200, 201), r.text)
    tid = r.json()["id"]
    r = c.post(f"/sessions/{sid}/assignments", headers=sa, json={**t, "title": "ZZ task 2"})
    tid2 = r.json()["id"]
    check("create task as student -> 403", code("POST", f"/sessions/{sid}/assignments", "stu_member", json=t) == 403)
    check("create task as guest -> 401", code("POST", f"/sessions/{sid}/assignments", "guest", json=t) == 401)
    check("list tasks guest -> 401", code("GET", f"/sessions/{sid}/assignments", "guest") == 401)
    check("list tasks unregistered student -> 404", code("GET", f"/sessions/{sid}/assignments", "stu_unreg") == 404)
    for who in ("stu_member", "admin", "super_admin"):
        r = c.get(f"/sessions/{sid}/assignments", headers=roles[who])
        check(f"list tasks {who} -> 200", r.status_code == 200 and any(a["id"] == tid for a in r.json()), r.status_code)
    check("view task guest -> 401", code("GET", f"/assignments/{tid}", "guest") == 401)
    check("view task unregistered student -> 404", code("GET", f"/assignments/{tid}", "stu_unreg") == 404)
    for who in ("stu_member", "admin", "super_admin"):
        check(f"view task {who} -> 200", code("GET", f"/assignments/{tid}", who) == 200)
    check("view unknown task -> 404", code("GET", f"/assignments/{missing}", "admin") == 404)

    check("PATCH task guest -> 401", code("PATCH", f"/assignments/{tid}", "guest", json={"title": "x"}) == 401)
    check("PATCH task member student -> 403", code("PATCH", f"/assignments/{tid}", "stu_member", json={"title": "x"}) == 403)
    check("PATCH task unregistered student -> 403", code("PATCH", f"/assignments/{tid}", "stu_unreg", json={"title": "x"}) == 403)
    check("PATCH unknown task (admin) -> 404", code("PATCH", f"/assignments/{missing}", "admin", json={"title": "x"}) == 404)
    new_dl = (now + timedelta(days=5)).isoformat()
    r = c.patch(f"/assignments/{tid}", headers=admin, json={"title": "ZZ task edited", "description": "new", "deadline": new_dl})
    j = r.json()
    check("PATCH task as admin updates all fields", r.status_code == 200 and j["title"] == "ZZ task edited" and j["description"] == "new"
          and datetime.fromisoformat(j["deadline"]) == datetime.fromisoformat(new_dl), r.text)
    r = c.patch(f"/assignments/{tid}", headers=sa, json={"description": "only desc"})
    check("PATCH task as super_admin partial keeps title", r.status_code == 200 and r.json()["title"] == "ZZ task edited" and r.json()["description"] == "only desc", r.text)
    check("PATCH blank title -> 422", code("PATCH", f"/assignments/{tid}", "admin", json={"title": "  "}) == 422)
    check("PATCH null title -> 422", code("PATCH", f"/assignments/{tid}", "admin", json={"title": None}) == 422)
    check("PATCH null deadline -> 422", code("PATCH", f"/assignments/{tid}", "admin", json={"deadline": None}) == 422)
    check("PATCH bad deadline -> 422", code("PATCH", f"/assignments/{tid}", "admin", json={"deadline": "nope"}) == 422)

    r = c.post(f"/assignments/{tid}/submit", headers=s1, files={"file": ("s.png", PNG, "image/png")})
    check("student submits to task -> 200", r.status_code == 200, r.text)
    check("DELETE task guest -> 401", code("DELETE", f"/assignments/{tid2}", "guest") == 401)
    check("DELETE task student -> 403", code("DELETE", f"/assignments/{tid2}", "stu_member") == 403)
    check("DELETE task unknown -> 404", code("DELETE", f"/assignments/{missing}", "admin") == 404)
    r = c.delete(f"/assignments/{tid}", headers=admin)
    check("DELETE task with submissions -> 409 exact message", r.status_code == 409 and r.json() == {"detail": "This task has submissions and cannot be deleted."}, r.text)
    check("task still exists after 409", code("GET", f"/assignments/{tid}", "admin") == 200)
    check("DELETE task without submissions (super_admin) -> 200", code("DELETE", f"/assignments/{tid2}", "super_admin") == 200)
    check("deleted task -> 404", code("GET", f"/assignments/{tid2}", "admin") == 404)

    # ---------- C) announcements + comments ----------
    body = {"body": "ZZ hello <script>alert(1)</script>"}
    check("announcement guest -> 401", code("POST", f"/sessions/{sid}/announcements", "guest", json=body) == 401)
    check("announcement member student -> 403", code("POST", f"/sessions/{sid}/announcements", "stu_member", json=body) == 403)
    check("announcement unregistered student -> 403", code("POST", f"/sessions/{sid}/announcements", "stu_unreg", json=body) == 403)
    check("announcement unknown session (admin) -> 404", code("POST", f"/sessions/{missing}/announcements", "admin", json=body) == 404)
    r = c.post(f"/sessions/{sid}/announcements", headers=admin, json=body)
    check("announcement as admin -> 201, stored as plain text", r.status_code == 201 and r.json()["body"] == body["body"] and r.json()["kind"] == "announcement", r.text)
    ann_id = r.json()["id"]
    check("announcement author role label", r.json()["author_role"] == "admin" and r.json()["author_full_name"] == "Zz B8 admin", r.text)
    check("announcement as super_admin -> 201", code("POST", f"/sessions/{sid}/announcements", "super_admin", json={"body": "ZZ sa note"}) == 201)
    check("comment guest -> 401", code("POST", f"/sessions/{sid}/comments", "guest", json=body) == 401)
    check("comment unregistered student -> 404", code("POST", f"/sessions/{sid}/comments", "stu_unreg", json=body) == 404)
    r = c.post(f"/sessions/{sid}/comments", headers=s1, json={"body": "ZZ comment by member"})
    check("comment member student -> 201", r.status_code == 201 and r.json()["kind"] == "comment" and r.json()["author_role"] == "student", r.text)
    cm_id = r.json()["id"]
    check("comment admin -> 201", code("POST", f"/sessions/{sid}/comments", "admin", json={"body": "ZZ admin comment"}) == 201)
    check("comment empty -> 422", code("POST", f"/sessions/{sid}/comments", "stu_member", json={"body": ""}) == 422)
    check("comment whitespace only -> 422", code("POST", f"/sessions/{sid}/comments", "stu_member", json={"body": "   "}) == 422)
    check("comment 2001 chars -> 422", code("POST", f"/sessions/{sid}/comments", "stu_member", json={"body": "x" * 2001}) == 422)
    check("comment 2000 chars -> 201", code("POST", f"/sessions/{sid}/comments", "stu_member", json={"body": "y" * 2000}) == 201)
    check("comment unknown session -> 404", code("POST", f"/sessions/{missing}/comments", "stu_member", json=body) == 404)

    check("GET posts guest -> 401", code("GET", f"/sessions/{sid}/posts", "guest") == 401)
    check("GET posts unregistered student -> 404", code("GET", f"/sessions/{sid}/posts", "stu_unreg") == 404)
    check("GET posts unknown session -> 404", code("GET", f"/sessions/{missing}/posts", "admin") == 404)
    for who in ("stu_member", "admin", "super_admin"):
        r = c.get(f"/sessions/{sid}/posts", headers=roles[who])
        check(f"GET posts {who} -> 200", r.status_code == 200 and len(r.json()) >= 5, r.status_code)
    allp = c.get(f"/sessions/{sid}/posts", headers=s1).json()
    check("posts newest first", [p["created_at"] for p in allp] == sorted((p["created_at"] for p in allp), reverse=True))
    check("post shape (snake_case, int ids, iso offset)", set(allp[0]) == {"id", "session_id", "user_id", "kind", "body", "author_full_name", "author_role", "created_at", "edited_at"}
          and isinstance(allp[0]["id"], int) and datetime.fromisoformat(allp[0]["created_at"]).tzinfo is not None, allp[0])
    check("?kind=announcement filter", {p["kind"] for p in c.get(f"/sessions/{sid}/posts?kind=announcement", headers=s1).json()} == {"announcement"})
    check("?kind=comment filter", {p["kind"] for p in c.get(f"/sessions/{sid}/posts?kind=comment", headers=s1).json()} == {"comment"})
    check("?kind=bogus -> 422", c.get(f"/sessions/{sid}/posts?kind=bogus", headers=s1).status_code == 422)
    check("?limit=2", len(c.get(f"/sessions/{sid}/posts?limit=2", headers=s1).json()) == 2)
    check("?limit=101 -> 422", c.get(f"/sessions/{sid}/posts?limit=101", headers=s1).status_code == 422)
    check("?limit=0 -> 422", c.get(f"/sessions/{sid}/posts?limit=0", headers=s1).status_code == 422)
    check("?offset=-1 -> 422", c.get(f"/sessions/{sid}/posts?offset=-1", headers=s1).status_code == 422)
    p1 = c.get(f"/sessions/{sid}/posts?limit=2&offset=0", headers=s1).json()
    p2 = c.get(f"/sessions/{sid}/posts?limit=2&offset=2", headers=s1).json()
    check("offset paging gives different, consecutive rows", [p["id"] for p in p1 + p2] == [p["id"] for p in allp[:4]])

    check("DELETE post guest -> 401", code("DELETE", f"/posts/{cm_id}", "guest") == 401)
    check("DELETE post by other student -> fails (404)", code("DELETE", f"/posts/{cm_id}", "stu_unreg") == 404)
    check("post survives other student's delete", any(p["id"] == cm_id for p in c.get(f"/sessions/{sid}/posts", headers=s1).json()))
    check("DELETE announcement by student -> fails", code("DELETE", f"/posts/{ann_id}", "stu_member") == 404)
    check("DELETE unknown post -> 404", code("DELETE", f"/posts/{missing}", "admin") == 404)
    check("DELETE post by its author -> 200", code("DELETE", f"/posts/{cm_id}", "stu_member") == 200)
    r = c.post(f"/sessions/{sid}/comments", headers=s1, json={"body": "ZZ to be moderated"})
    check("DELETE student's post by admin -> 200", code("DELETE", f"/posts/{r.json()['id']}", "admin") == 200)
    r = c.post(f"/sessions/{sid}/comments", headers=s1, json={"body": "ZZ to be moderated 2"})
    check("DELETE student's post by super_admin -> 200", code("DELETE", f"/posts/{r.json()['id']}", "super_admin") == 200)
    check("DELETE own announcement as admin -> 200", code("DELETE", f"/posts/{ann_id}", "admin") == 200)

    codes = [c.post(f"/sessions/{sid}/comments", headers=s1, json={"body": f"ZZ spam {i}"}).status_code for i in range(15)]
    check("comment spam ends in 429", 429 in codes, codes)
    r = c.post(f"/sessions/{sid}/comments", headers=s1, json={"body": "x"})
    check("429 body is {'detail': ...}", r.status_code == 429 and "detail" in r.json(), r.text)

    # ---------- deleting an event removes its resources, posts and files ----------
    ev2 = c.post("/events/standalone", headers=sa, json={
        "event": {"title": "ZZ B8 cleanup event"},
        "session": {"title": "ZZ B8 cleanup session", "starts_at": (now + timedelta(days=3)).isoformat(),
                    "ends_at": (now + timedelta(days=3, hours=2)).isoformat()}}).json()
    sid2 = c.get(f"/events/{ev2['id']}/sessions", headers=sa).json()[0]["id"]
    r = c.post(f"/sessions/{sid2}/resources", headers=admin, data={"title": "ZZ cleanup file"}, files={"file": ("c.pdf", PDF)})
    c.post(f"/sessions/{sid2}/announcements", headers=admin, json={"body": "ZZ cleanup post"})
    n_before = len(os.listdir(stored_dir))
    check("event delete (no registrations) -> 200", c.delete(f"/events/{ev2['id']}", headers=sa).status_code == 200)
    check("event delete removed the resource file from disk", len(os.listdir(stored_dir)) == n_before - 1)

    width = max(len(n) for n, _, _ in results)
    failed = 0
    for name, ok, detail in results:
        if not ok:
            failed += 1
        print(("PASS" if ok else "FAIL"), name.ljust(width), "" if ok else detail)
    print(f"\n{len(results) - failed}/{len(results)} passed")
    print(f"Test data left: event {event_id} / session {sid}, accounts {list(emails.values())}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

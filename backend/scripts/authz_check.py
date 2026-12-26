import os
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone

import httpx

BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000")
results: list[tuple[str, str, str]] = []
created_emails: list[str] = []
created_event_ids: list[int] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, "PASS" if ok else "FAIL", detail))


def skip(name: str, detail: str) -> None:
    results.append((name, "SKIPPED", detail))


def detail_of(response: httpx.Response) -> str:
    try:
        detail = response.json().get("detail")
    except Exception:
        detail = response.text[:200]
    return str(detail)


def step_failed(step: str, response: httpx.Response) -> None:
    print(f"  setup step '{step}' failed: HTTP {response.status_code} - {detail_of(response)}")


def login(client: httpx.Client, email: str, password: str) -> str | None:
    response = client.post("/auth/login", data={"username": email, "password": password})
    if response.status_code != 200:
        step_failed("login", response)
        return None
    return response.json()["access_token"]


def sample_answers(form: dict | None) -> dict:
    answers: dict = {}
    for field in (form or {}).get("fields", []):
        kind = field["type"]
        if kind == "checkbox":
            answers[field["key"]] = True
        elif kind == "number":
            answers[field["key"]] = 1
        elif kind == "dropdown":
            answers[field["key"]] = field["options"][0]
        else:
            answers[field["key"]] = "zz_test"
    return answers


def find_free_open_session(client: httpx.Client, headers: dict) -> tuple[int, dict | None] | None:
    response = client.get("/events", headers=headers)
    if response.status_code != 200:
        step_failed("list events", response)
        return None
    now = datetime.now(timezone.utc)
    for event in response.json():
        if event.get("status") != "PUBLISHED":
            continue
        deadline = event.get("registration_deadline")
        if deadline and datetime.fromisoformat(deadline.replace("Z", "+00:00")) < now:
            continue
        sessions = client.get(f"/events/{event['id']}/sessions", headers=headers)
        if sessions.status_code != 200:
            step_failed(f"list sessions of event {event['id']}", sessions)
            continue
        form = None
        if event.get("has_form"):
            form_response = client.get(f"/events/{event['id']}/form", headers=headers)
            if form_response.status_code != 200:
                step_failed(f"get form of event {event['id']}", form_response)
                continue
            form = form_response.json().get("form")
        for session in sessions.json():
            if float(session.get("fee_amount") or 0) != 0:
                continue
            capacity = session.get("capacity") or event.get("capacity")
            if capacity and session.get("registered_count", 0) >= capacity:
                continue
            return session["id"], form
    return None


def signup_throwaway(client: httpx.Client, email: str, password: str) -> bool:
    body = {"full_name": "Zz Test Student", "primary_email": email, "password": password}
    for attempt in range(2):
        response = client.post("/auth/signup", json=body)
        if response.status_code == 201:
            return True
        if response.status_code == 429 and attempt == 0:
            print("  signup rate-limited, waiting 61 seconds...")
            time.sleep(61)
            continue
        step_failed("signup", response)
        return False
    return False


def create_open_free_event(client: httpx.Client, super_admin: dict) -> tuple[int, None] | None:
    """Creates and publishes a free standalone event whose session is still in the future. Needs super_admin to publish."""
    now = datetime.now(timezone.utc)
    body = {
        "event": {"title": "ZZ authz_check free event"},
        "session": {
            "title": "ZZ authz_check session",
            "starts_at": (now + timedelta(days=3)).isoformat(),
            "ends_at": (now + timedelta(days=3, hours=2)).isoformat(),
        },
    }
    created = client.post("/events/standalone", headers=super_admin, json=body)
    if created.status_code != 201:
        step_failed("create test event", created)
        return None
    event_id = created.json()["id"]
    created_event_ids.append(event_id)
    published = client.post(f"/events/{event_id}/publish", headers=super_admin)
    if published.status_code != 200:
        step_failed("publish test event", published)
        return None
    sessions = client.get(f"/events/{event_id}/sessions", headers=super_admin)
    if sessions.status_code != 200 or not sessions.json():
        step_failed("list sessions of test event", sessions)
        return None
    print(f"  created test event {event_id}")
    return sessions.json()[0]["id"], None


def create_victim_registration(
    client: httpx.Client, admin: dict, super_admin: dict | None = None
) -> tuple[int | None, str | None]:
    picked = find_free_open_session(client, admin)
    if picked is None and super_admin is not None:
        picked = create_open_free_event(client, super_admin)
    if picked is None:
        reason = "no free open event available (set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD so the check can create one)"
        print(reason)
        return None, reason
    session_id, form = picked

    email = f"zz_test_{secrets.token_hex(4)}@test.com"
    password = "Zz-Test-" + secrets.token_urlsafe(12)
    print(f"  throwaway student: {email}")
    created_emails.append(email)
    if not signup_throwaway(client, email, password):
        return None, ""
    token = login(client, email, password)
    if not token:
        return None, ""
    headers = {"Authorization": f"Bearer {token}"}
    roll = "".join(secrets.choice("0123456789") for _ in range(11))
    profile = client.patch("/auth/me", headers=headers, json={"phone": "03001234567", "roll_number": roll})
    if profile.status_code != 200:
        step_failed("profile update", profile)
    response = client.post(
        f"/registrations/sessions/{session_id}", headers=headers, json={"answers": sample_answers(form)}
    )
    if response.status_code != 201:
        step_failed(f"register for session {session_id}", response)
        return None, ""
    return response.json()["id"], None


def main() -> int:
    creds = {k: os.environ.get(k) for k in ("ADMIN_EMAIL", "ADMIN_PASSWORD", "STUDENT_EMAIL", "STUDENT_PASSWORD")}
    missing = [k for k, v in creds.items() if not v]
    if missing:
        print("Missing environment variables: " + ", ".join(missing))
        return 2

    with httpx.Client(base_url=BASE, timeout=15) as client:
        admin_token = login(client, creds["ADMIN_EMAIL"], creds["ADMIN_PASSWORD"])
        student_token = login(client, creds["STUDENT_EMAIL"], creds["STUDENT_PASSWORD"])
        if not admin_token or not student_token:
            print("Admin or student login failed.")
            return 2
        admin = {"Authorization": f"Bearer {admin_token}"}
        student = {"Authorization": f"Bearer {student_token}"}

        for path in ("/registrations/me", "/users", "/certificates/me"):
            code = client.get(path).status_code
            check(f"no token GET {path} -> 401", code == 401, str(code))

        code = client.post("/events/standalone", json={}).status_code
        check("no token POST /events/standalone -> 401", code == 401, str(code))

        events = client.get("/events", headers=admin).json()
        event_id = events[0]["id"] if events else None
        student_attempts = [
            ("GET", "/users", None),
            ("POST", "/events", {}),
            ("POST", "/events/standalone", {}),
            ("PATCH", "/registrations/1/attendance", {"attended": True}),
        ]
        if event_id is not None:
            student_attempts.append(("POST", f"/events/{event_id}/certificates/issue", {}))
        for method, path, body in student_attempts:
            code = client.request(method, path, headers=student, json=body).status_code
            check(f"student {method} {path} -> 403", code == 403, str(code))

        missing_id = 2_000_000_000
        destructive = [
            ("DELETE", f"/events/{missing_id}"),
            ("DELETE", f"/sessions/{missing_id}"),
            ("PATCH", f"/events/{missing_id}/finish"),
            ("PATCH", f"/events/{missing_id}/reopen"),
        ]
        for method, path in destructive:
            code = client.request(method, path).status_code
            check(f"no token {method} {path} -> 401", code == 401, str(code))
            code = client.request(method, path, headers=student).status_code
            check(f"student {method} {path} -> 403", code == 403, str(code))
            code = client.request(method, path, headers=admin).status_code
            check(f"admin {method} {path} -> 403", code == 403, str(code))

        settings_path = f"/events/{missing_id}/certificate-settings"
        code = client.put(settings_path, json={}).status_code
        check(f"no token PUT {settings_path} -> 401", code == 401, str(code))
        code = client.put(settings_path, headers=student, json={}).status_code
        check(f"student PUT {settings_path} -> 403", code == 403, str(code))

        # B8 routes: resources, task edit/delete, announcements/comments.
        b8_session = events and client.get(f"/events/{event_id}/sessions", headers=admin).json()
        b8_session_id = b8_session[0]["id"] if b8_session else missing_id
        b8_admin_only = [
            ("POST", f"/sessions/{b8_session_id}/resources", {"title": "zz", "url": "https://example.com"}),
            ("DELETE", f"/resources/{missing_id}", None),
            ("PATCH", f"/assignments/{missing_id}", {"title": "zz"}),
            ("DELETE", f"/assignments/{missing_id}", None),
            ("POST", f"/sessions/{b8_session_id}/announcements", {"body": "zz"}),
        ]
        for method, path, body in b8_admin_only:
            code = client.request(method, path, json=body).status_code
            check(f"no token {method} {path} -> 401", code == 401, str(code))
            code = client.request(method, path, headers=student, json=body).status_code
            check(f"student {method} {path} -> 403", code == 403, str(code))
        b8_members_only = [
            ("GET", f"/sessions/{b8_session_id}/resources"),
            ("GET", f"/resources/{missing_id}/file"),
            ("GET", f"/assignments/{missing_id}"),
            ("GET", f"/sessions/{b8_session_id}/posts"),
            ("POST", f"/sessions/{b8_session_id}/comments"),
            ("DELETE", f"/posts/{missing_id}"),
        ]
        for method, path in b8_members_only:
            code = client.request(method, path).status_code
            check(f"no token {method} {path} -> 401", code == 401, str(code))
        # A student with no confirmed registration on the session must get 404, never 403 or data.
        # (Skipped when the student happens to be confirmed on it; the fixed missing id still checks 404.)
        for method, path in [
            ("GET", f"/sessions/{missing_id}/resources"),
            ("GET", f"/sessions/{missing_id}/posts"),
            ("GET", f"/sessions/{missing_id}/assignments"),
            ("GET", f"/resources/{missing_id}/file"),
            ("GET", f"/assignments/{missing_id}"),
        ]:
            code = client.request(method, path, headers=student).status_code
            check(f"student {method} {path} (unknown/non-member) -> 404", code == 404, str(code))
        victim_session = client.get("/registrations/me", headers=student).json()
        confirmed_ids = {r["session_id"] for r in victim_session if r["status"] == "CONFIRMED"}
        outsider_session_id = next((s["id"] for s in b8_session or [] if s["id"] not in confirmed_ids), None)
        if outsider_session_id is not None:
            for method, path in [
                ("GET", f"/sessions/{outsider_session_id}/resources"),
                ("GET", f"/sessions/{outsider_session_id}/posts"),
                ("GET", f"/sessions/{outsider_session_id}/assignments"),
            ]:
                code = client.request(method, path, headers=student).status_code
                check(f"non-member student {method} {path} -> 404", code == 404, str(code))
            code = client.post(f"/sessions/{outsider_session_id}/comments", headers=student, json={"body": "zz"}).status_code
            check(f"non-member student POST comments on {outsider_session_id} -> 404", code == 404, str(code))
        else:
            skip("non-member student 404 checks", "student is confirmed on the only visible session")

        super_admin = None
        if os.environ.get("SUPER_ADMIN_EMAIL") and os.environ.get("SUPER_ADMIN_PASSWORD"):
            sa_token = login(client, os.environ["SUPER_ADMIN_EMAIL"], os.environ["SUPER_ADMIN_PASSWORD"])
            super_admin = {"Authorization": f"Bearer {sa_token}"} if sa_token else None
        victim_reg_id, skip_reason = create_victim_registration(client, admin, super_admin)
        if victim_reg_id is None and skip_reason:
            skip("second student registration setup", skip_reason)
        elif victim_reg_id is None:
            check("second student registration setup", False, "see failed setup step above")
        else:
            targets = [
                ("GET", f"/registrations/{victim_reg_id}", None, None),
                ("GET", f"/registrations/{victim_reg_id}/receipt", None, None),
                ("POST", f"/registrations/{victim_reg_id}/cancel", None, None),
                ("PATCH", f"/registrations/{victim_reg_id}/attendance", {"attended": True}, None),
                ("PUT", f"/registrations/{victim_reg_id}/answers", {"answers": {}}, None),
                ("POST", f"/registrations/{victim_reg_id}/receipt", None, {"file": ("zz_test.png", b"zz_test", "image/png")}),
                ("POST", f"/registrations/{victim_reg_id}/approve", None, None),
                ("POST", f"/registrations/{victim_reg_id}/reject", {"reason": "zz_test"}, None),
            ]
            for method, path, body, files in targets:
                kwargs = {"files": files} if files else {"json": body}
                code = client.request(method, path, headers=student, **kwargs).status_code
                check(f"student1 {method} {path} on student2's registration denied", code in (403, 404), str(code))

        me = client.get("/auth/me", headers=student)
        certs = client.get("/certificates/me", headers=student).json()
        if me.status_code == 200:
            uid = me.json()["id"]
            check("student /certificates/me only own", all(c["user_id"] == uid for c in certs), f"{len(certs)} certs")
        else:
            check("student /certificates/me only own", False, f"/auth/me returned {me.status_code}")

        codes = [
            client.post("/auth/login", data={"username": creds["STUDENT_EMAIL"], "password": "wrong-password-zz"}).status_code
            for _ in range(12)
        ]
        check("rapid wrong-password logins end in 429", codes[-1] == 429, str(codes))

        for event_id in created_event_ids:
            if super_admin is not None:
                client.patch(f"/events/{event_id}/finish", headers=super_admin)

    width = max(len(name) for name, _, _ in results)
    for name, status, detail in results:
        print(f"{status.ljust(7)}  {name.ljust(width)}  {detail}")
    for event_id in created_event_ids:
        print(f"Test event left in database (finished, has a registration): {event_id}")
    for email in created_emails:
        print(f"Throwaway student left in database (delete later): {email}")
    return 0 if all(status != "FAIL" for _, status, _ in results) else 1


if __name__ == "__main__":
    sys.exit(main())

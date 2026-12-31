import React from 'react';
import { Calendar, MapPin, Users, ArrowUpRight, User, Video, ExternalLink } from 'lucide-react';
import { SessionItem } from '../types';
import { getSessionCapacity } from '../utils/capacityHelper';
import MeetingLinks from './MeetingLinks';

interface SessionCardProps {
  session: SessionItem;
  onClick: (session: SessionItem) => void;
}

export const SessionCard: React.FC<SessionCardProps> = ({ session, onClick }) => {
  const capacityInfo = getSessionCapacity(session);

  const getBadgeStyle = () => {
    if (session.backendStatus === 'live') {
      return {
        label: 'Live',
        classes: 'bg-rose-600 text-white border border-rose-400 font-semibold shadow-sm shadow-rose-900/40',
        dot: 'bg-white animate-pulse',
      };
    }
    if (session.backendStatus === 'concluded') {
      return {
        label: 'Concluded',
        classes: 'bg-white/10 text-white/70 border border-white/20 opacity-75',
        dot: 'bg-white/50',
      };
    }
    if (capacityInfo.isCapacityFull) {
      return {
        label: 'Full',
        classes: 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold',
        dot: 'bg-amber-400',
      };
    }
    if (!capacityInfo.registrationOpen) {
      return {
        label: 'Closed',
        classes: 'bg-white/10 text-white/70 border border-white/20 opacity-80',
        dot: 'bg-white/50',
      };
    }
    return {
      label: 'Upcoming',
      classes: 'bg-[var(--accent-15)] text-[var(--primary-accent)] border border-[var(--accent-30)]',
      dot: 'bg-[var(--primary-accent)]',
    };
  };

  const badge = getBadgeStyle();

  return (
    <div
      id={`session-card-${session.id}`}
      onClick={() => onClick(session)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick(session);
        }
      }}
      className="glass-panel-interactive group relative flex flex-col justify-between p-5 rounded-2xl cursor-pointer active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-accent)]"
    >
      {/* Top row: Category tag & Status Badge */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[11px] font-inter uppercase tracking-wider text-[var(--primary-accent)] font-medium bg-[var(--accent-15)] border border-[var(--accent-30)] px-2 py-0.5 rounded-lg truncate max-w-[65%]">
            {session.wing || session.society}
          </span>

          {/* Status Badge */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-inter font-medium leading-normal shrink-0 ${badge.classes}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
            <span>{badge.label}</span>
          </span>
        </div>

        {/* Title */}
        <h3 className="font-poppins font-medium text-[16px] sm:text-[17px] text-[var(--text-primary)] leading-snug group-hover:text-[var(--primary-accent)] transition-colors mb-2 line-clamp-2">
          {session.title}
        </h3>

        {/* Optional Speaker */}
        {session.speaker && (
          <div className="flex items-center gap-2 text-[12px] font-inter text-[var(--text-secondary)] mb-1.5">
            <User className="w-3.5 h-3.5 text-[var(--primary-accent)] shrink-0" />
            <span className="truncate font-medium text-[var(--text-primary)]">
              {session.speaker}
            </span>
          </div>
        )}

        {/* Date & Time line */}
        <div className="flex items-center gap-2 text-[13px] font-inter text-[var(--text-secondary)] mb-1.5">
          <Calendar className="w-3.5 h-3.5 text-[var(--primary-accent)] shrink-0" />
          <span className="truncate">{session.date} · {session.time}</span>
        </div>

        {/* Location line */}
        <div className="flex items-center gap-2 text-[13px] font-inter text-[var(--text-secondary)]">
          <MapPin className="w-3.5 h-3.5 text-[var(--primary-accent)] shrink-0" />
          <span className="truncate">{session.location}</span>
        </div>
      </div>

      {/* Footer information & action hint */}
      <div className="mt-4 pt-3 border-t border-[var(--panel-border)] flex items-center justify-between gap-2 text-[12px] font-inter">
        <div className="flex items-center gap-1.5 text-[var(--text-secondary)] truncate min-w-0">
          <Users className={`w-3.5 h-3.5 shrink-0 ${capacityInfo.isCapacityFull ? 'text-amber-600 dark:text-amber-400' : 'text-[var(--primary-accent)]'}`} />
          <span className={`truncate ${capacityInfo.isCapacityFull ? 'text-amber-700 dark:text-amber-300 font-medium' : ''}`}>
            {capacityInfo.isCapacityFull
              ? `Full · ${capacityInfo.capacityLabel}`
              : capacityInfo.capacityLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <MeetingLinks session={session} compact />

          <span className="inline-flex items-center gap-1 text-[var(--primary-accent)] font-medium group-hover:translate-x-0.5 transition-transform">
            <span>View</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </div>
  );
};


"use client";

import {
  Globe2,
  ArrowUpRight,
  Users,
  CalendarDays,
  GraduationCap,
} from "lucide-react";

export default function PublicClassroomCard({
  classroom,
  onOpen,
}) {
  const memberCount = Array.isArray(classroom?.members)
    ? classroom.members.length
    : 0;

  const classroomName =
    classroom?.name?.trim() || "Untitled Classroom";

  const description =
    classroom?.description?.trim() ||
    "A public classroom open for everyone to learn and collaborate.";

  const hostName =
    classroom?.host?.name || "Unknown Host";

  const hostImage = classroom?.host?.image;

  const initials = hostName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");

  const formattedDate = classroom?.createdAt
    ? new Date(classroom.createdAt).toLocaleDateString(
        "en-IN",
        {
          day: "numeric",
          month: "short",
          year: "numeric",
        }
      )
    : null;

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101010] p-5 transition-all duration-300 hover:-translate-y-1 hover:border-white/20 hover:bg-[#151515] hover:shadow-[0_16px_50px_rgba(0,0,0,0.45)] sm:p-6">

      {/* Background glow */}
      <div className="pointer-events-none absolute -right-20 -top-24 h-48 w-48 rounded-full bg-emerald-400/[0.07] blur-3xl transition-all duration-500 group-hover:bg-emerald-400/[0.13]" />

      {/* Top accent */}
      <div className="absolute left-0 top-0 h-[2px] w-0 bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-500 group-hover:w-full" />

      <div className="relative flex h-full flex-col">

        {/* Header */}
        <div className="flex items-center justify-between gap-3">

          <div className="flex items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/[0.07] px-3 py-1.5">
            <Globe2
              size={13}
              className="text-emerald-400"
            />

            <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-emerald-400">
              Public
            </span>
          </div>

          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.04] text-slate-400 transition-all duration-300 group-hover:border-emerald-400/20 group-hover:text-emerald-400">
            <GraduationCap size={18} />
          </div>
        </div>

        {/* Classroom information */}
        <div className="mt-7">
          <h3
            title={classroomName}
            className="line-clamp-1 text-xl font-bold tracking-tight text-white transition-colors group-hover:text-emerald-50 sm:text-2xl"
          >
            {classroomName}
          </h3>

          <p className="mt-3 min-h-[48px] line-clamp-2 text-sm leading-6 text-slate-400">
            {description}
          </p>
        </div>

        {/* Host */}
        <div className="mt-6 flex items-center gap-3">

          {hostImage ? (
            <img
              src={hostImage}
              alt={`${hostName}'s profile`}
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-full border border-white/10 object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-400/20 bg-emerald-400/10 text-xs font-bold text-emerald-400">
              {initials || "?"}
            </div>
          )}

          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
              Hosted by
            </p>

            <p
              title={hostName}
              className="mt-0.5 truncate text-sm font-semibold text-slate-200"
            >
              {hostName}
            </p>
          </div>
        </div>

        {/* Divider */}
        <div className="my-5 border-t border-white/[0.08]" />

        {/* Stats */}
        <div className="flex items-center justify-between gap-3">

          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.05] text-slate-400">
              <Users size={16} />
            </div>

            <div>
              <p className="text-sm font-bold text-white">
                {memberCount}
              </p>

              <p className="text-[11px] text-slate-500">
                {memberCount === 1 ? "Member" : "Members"}
              </p>
            </div>
          </div>

          {formattedDate && (
            <div className="flex items-center gap-2 text-right">
              <CalendarDays
                size={15}
                className="text-slate-500"
              />

              <div>
                <p className="text-[11px] text-slate-500">
                  Created
                </p>

                <p className="text-xs font-medium text-slate-300">
                  {formattedDate}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Button */}
        <button
          type="button"
          onClick={onOpen}
          className="mt-auto py-3 flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3.5 mt-6 text-sm font-semibold text-white transition-all duration-300 hover:border-emerald-400/30 hover:bg-emerald-400 hover:text-black focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
        >
          <span>Explore Classroom</span>

          <ArrowUpRight
            size={18}
            className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          />
        </button>

      </div>
    </article>
  );
}

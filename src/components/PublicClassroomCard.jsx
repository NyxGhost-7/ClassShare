
"use client";

import {
  Globe2,
  ArrowRight,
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
    <article onClick={onOpen} className="group relative cursor-pointer flex h-full flex-col overflow-hidden rounded-lg border border-white/10 bg-[#000000] p-5 transition-all duration-300 hover:-translate-y-1 hover:border-white/20 hover:bg-white/10 hover:shadow-[0_16px_50px_rgba(0,0,0,0.45)] sm:p-6">

      {/* Background glow */}
     
      <div className="relative flex h-full flex-col">

        {/* Header */}
        <div className="flex items-center justify-between gap-3">

          <div className="flex items-center gap-2 rounded-full  px-3 py-1.5">
           

            <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-emerald-400">
              Public   
            </span>

          </div>
          <div>
            <h3
            title={classroomName}
            className="line-clamp-1 text-l font-bold tracking-tight text-white transition-colors group-hover:text-emerald-50 sm:text-2xl"
          >
            {classroomName}
          </h3></div>

         
        </div>

        {/* Classroom information */}
    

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

      

        {/* Button */}
        <button
          type="button"
          onClick={onOpen}
          className="mt-auto py-3 flex w-full items-center justify-between rounded-sm px-4 py-3.5 mt-6 text-sm font-semibold text-white transition-all duration-300 hover:border-emerald-400/30 hover:bg-emerald-400 hover:text-black focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
        >
          <span>Explore Classroom</span>

          <ArrowRight
            size={18}
            className="transition-transform duration-300 group-hover:translate-x-0.9 group-hover:-translate-y-0.5"
          />
        </button>

      </div>
    </article>
  );
}

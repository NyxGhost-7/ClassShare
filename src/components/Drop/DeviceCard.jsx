
import {
  Laptop,
  Smartphone,
  Monitor,
  Tablet,
  Wifi
} from "lucide-react";

export default function DeviceCard({
  name,
  role = "receiver",
  status = "waiting"
}) {
  const Icon =
    /iphone|android|phone/i.test(name || "")
      ? Smartphone
      : /ipad|tablet/i.test(name || "")
        ? Tablet
        : /mac|laptop/i.test(name || "")
          ? Laptop
          : Monitor;

  return (
    <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">

      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/5">
        <Icon size={24} className="text-white"/>
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {name || "Unknown device"}
        </p>

        <p className="mt-1 text-xs text-slate-400">
          {role === "sender" ? "Sending device" : "Receiving device"}
        </p>
      </div>

      <div className="flex items-center gap-2 text-xs text-slate-400">
        <span className={`h-2 w-2 rounded-full ${
          status === "connected"
            ? "bg-green-400"
            : "bg-yellow-400"
        }`}/>

        <Wifi size={15}/>

        {status}
      </div>

    </div>
  );
}

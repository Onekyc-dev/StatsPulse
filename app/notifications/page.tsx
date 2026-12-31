import type { Metadata } from "next";
import { Bell, CalendarClock, Goal, Radio } from "lucide-react";

export const metadata: Metadata = { title: "Notifications" };

const types = [
  { icon: Goal, title: "Goals and match events", description: "Updates from teams and competitions you follow." },
  { icon: CalendarClock, title: "Match reminders", description: "Reminders before your selected matches begin." },
  { icon: Radio, title: "Live match updates", description: "Important live developments and full-time results." },
];

export default function NotificationsPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-[#E53935]"><Bell size={22} /></span>
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Notifications</h1>
          <p className="mt-0.5 text-sm text-gray-500">Match alerts and updates that matter to you.</p>
        </div>
      </div>
      <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="font-semibold text-gray-900">Your notification centre</h2>
        <p className="mt-2 text-sm leading-6 text-gray-600">Your notifications will appear here when the alert system is enabled for your account.</p>
      </section>
      <section className="mt-5 grid gap-3 sm:grid-cols-3">
        {types.map(({ icon: Icon, title, description }) => (
          <div key={title} className="rounded-2xl border border-gray-200 bg-white p-4">
            <Icon size={20} className="text-[#E53935]" />
            <h3 className="mt-3 text-sm font-semibold text-gray-900">{title}</h3>
            <p className="mt-1 text-xs leading-5 text-gray-500">{description}</p>
          </div>
        ))}
      </section>
    </main>
  );
}

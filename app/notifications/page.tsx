import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { NotificationInbox } from "@/components/notifications/NotificationInbox";

export const metadata: Metadata = { title: "Notifications" };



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
      <div className="mt-6"><NotificationInbox /></div>
    </main>
  );
}

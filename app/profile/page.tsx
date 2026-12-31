import type { Metadata } from "next";
import { Bell, CircleUserRound, Heart, ShieldCheck, Volume2 } from "lucide-react";
import { ProfileManager } from "@/components/profile/ProfileManager";
import { NotificationSoundStudio } from "@/components/profile/NotificationSoundStudio";
import { InstallGuide } from "@/components/profile/InstallGuide";

export const metadata: Metadata = { title: "Profile" };

const plannedSections = [
  { icon: Heart, title: "Teams and competitions", description: "Manage the teams and leagues you follow." },
  { icon: Bell, title: "Notifications and reminders", description: "Choose match alerts, reminder timing and quiet hours." },
  { icon: Volume2, title: "Notification sounds", description: "Choose and preview your preferred alert sound." },
  { icon: ShieldCheck, title: "Account and security", description: "Password recovery and additional account security controls." },
];

export default function ProfilePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-[#E53935]"><CircleUserRound size={23} /></span>
        <div><h1 className="font-display text-2xl font-extrabold tracking-tight">Your profile</h1><p className="mt-0.5 text-sm text-gray-500">Account details and StatsPulse preferences.</p></div>
      </div>
      <div className="mt-6"><ProfileManager /></div>
      <div className="mt-5"><NotificationSoundStudio /></div>
      <div className="mt-5"><InstallGuide /></div>
      <section className="mt-6 space-y-3">
        {plannedSections.map(({ icon: Icon, title, description }) => (
          <div key={title} className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-[#E53935]"><Icon size={19} /></span>
            <div className="min-w-0"><h3 className="text-sm font-semibold text-gray-900">{title}</h3><p className="mt-0.5 text-xs leading-5 text-gray-500">{description}</p></div>
            <span className="ml-auto shrink-0 text-[10px] font-semibold text-gray-400">Coming next</span>
          </div>
        ))}
      </section>
    </main>
  );
}

import type { Metadata } from "next";
import { Bell, CircleUserRound, Heart, Settings, ShieldCheck, Volume2 } from "lucide-react";

export const metadata: Metadata = { title: "Profile" };

const sections = [
  { icon: CircleUserRound, title: "Personal information", description: "Your name, username, email and profile picture." },
  { icon: Heart, title: "Teams and competitions", description: "Manage the teams and leagues you follow." },
  { icon: Bell, title: "Notifications and reminders", description: "Choose match alerts, reminder timing and quiet hours." },
  { icon: Volume2, title: "Notification sounds", description: "Choose and preview your preferred alert sound." },
  { icon: ShieldCheck, title: "Account and security", description: "Sign-in details, password and account security." },
];

export default function ProfilePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-[#E53935]"><CircleUserRound size={23} /></span>
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Your profile</h1>
          <p className="mt-0.5 text-sm text-gray-500">Account details and your StatsPulse preferences.</p>
        </div>
      </div>
      <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-500"><CircleUserRound size={25} /></span>
          <div>
            <h2 className="font-semibold text-gray-900">Your StatsPulse account</h2>
            <p className="text-sm text-gray-500">Sign-in and profile setup are coming in the account phase.</p>
          </div>
        </div>
      </section>
      <section className="mt-6 space-y-3">
        {sections.map(({ icon: Icon, title, description }) => (
          <div key={title} className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-[#E53935]"><Icon size={19} /></span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
              <p className="mt-0.5 text-xs leading-5 text-gray-500">{description}</p>
            </div>
            <Settings size={16} className="ml-auto shrink-0 text-gray-300" />
          </div>
        ))}
      </section>
    </main>
  );
}

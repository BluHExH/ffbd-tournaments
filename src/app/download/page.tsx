"use client";

import Link from "next/link";
import { Download, Smartphone, ShieldCheck, Gamepad2, CheckCircle2, ArrowRight, Info } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { useLanguage } from "@/context/LanguageContext";
import { BRAND } from "@/lib/brand";

const APK_URL = "https://github.com/BluHExH/ffbd-tournaments/releases/download/android-gradle-apk-37/BANGLAR-TOURNAMENTS-APK-37.apk";

export default function DownloadPage() {
  const { lang } = useLanguage();
  const bn = lang === "bn";
  const benefits = bn
    ? ["টুর্নামেন্টে সরাসরি Join ও Slot Booking", "নিজের ম্যাচ ও বুকিংয়ের তথ্য দেখা", "রুম আইডি ও পাসওয়ার্ড পাওয়া", "ওয়ালেট ও ম্যাচের আপডেট"]
    : ["Join tournaments and book your slots", "View your matches and booking details", "Get room ID and password updates", "Track wallet and match updates"];

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-[#080F1D] text-white">
        <section className="relative isolate overflow-hidden pt-28 pb-16 sm:pt-36 sm:pb-24">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.cover} alt="" aria-hidden className="absolute inset-0 -z-20 h-full w-full object-cover opacity-35" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#080F1D]/75 via-[#080F1D]/90 to-[#080F1D]" />
          <div className="absolute -top-28 left-1/2 -z-10 h-80 w-80 -translate-x-1/2 rounded-full bg-[#FF5C00]/20 blur-[100px]" />
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {bn ? "অফিশিয়াল অ্যান্ড্রয়েড অ্যাপ" : "OFFICIAL ANDROID APP"}
              </div>
              <h1 className="font-heading text-4xl font-bold leading-[1.05] sm:text-5xl md:text-6xl">
                {bn ? <>গেমে নামো। <span className="text-[#FF6A1A]">জিতো।</span></> : <>Play More.<br /><span className="text-[#FF6A1A]">Win Bigger.</span></>}
              </h1>
              <p className="mt-6 max-w-xl text-base leading-8 text-slate-300 sm:text-lg">
                {bn ? "টুর্নামেন্ট ব্রাউজ করো Website-এ, আর Slot Booking ও Match-এ অংশ নিতে ব্যবহার করো BANGLAR TOURNAMENTS Android App।" : "Browse tournaments on our website, then use the BANGLAR TOURNAMENTS Android app to book slots and compete in matches."}
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <a href={APK_URL} className="btn btn-primary min-h-14 gap-3 px-7 text-base" download>
                  <Download className="h-5 w-5" />{bn ? "APK ডাউনলোড করুন" : "Download APK"}
                </a>
                <Link href="/tournaments" className="btn btn-secondary min-h-14 gap-2 px-7">
                  {bn ? "টুর্নামেন্ট দেখুন" : "Explore Tournaments"}<ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5"><Smartphone className="h-4 w-4" /> Android</span>
                <span>APK · 37.3 MB</span><span>Version #37</span>
              </div>
            </div>
            <div className="relative mx-auto w-full max-w-md">
              <div className="absolute inset-8 rounded-full bg-[#FF5C00]/20 blur-3xl" />
              <div className="relative rounded-[2rem] border border-white/10 bg-gradient-to-br from-white/10 to-white/[0.03] p-5 shadow-2xl backdrop-blur-xl sm:p-7">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={BRAND.logo} alt={BRAND.name} className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/15" />
                    <div><p className="font-heading text-lg font-bold">BANGLAR</p><p className="text-xs tracking-[0.18em] text-[#FF6A1A]">TOURNAMENTS</p></div>
                  </div>
                  <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-bold text-emerald-300">ANDROID</span>
                </div>
                <div className="my-7 rounded-2xl border border-white/10 bg-[#101B2D] p-6 text-center">
                  <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-[#FF5C00] to-[#FF9A24] shadow-[0_12px_40px_rgba(255,92,0,0.3)]"><Gamepad2 className="h-12 w-12 text-white" /></div>
                  <h2 className="mt-5 font-heading text-2xl font-bold">Your Battle Starts Here</h2>
                  <p className="mt-2 text-sm text-slate-400">{bn ? "এক অ্যাপেই টুর্নামেন্টের সম্পূর্ণ অভিজ্ঞতা" : "Your tournament experience in one app"}</p>
                </div>
                <div className="space-y-3">
                  {benefits.map((item) => <div key={item} className="flex items-center gap-3 text-sm text-slate-200"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />{item}</div>)}
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-5 text-xs text-slate-400"><span>Package: com.banglartournaments.app</span><ShieldCheck className="h-5 w-5 text-emerald-400" /></div>
              </div>
            </div>
          </div>
        </section>
        <section className="bg-[#0D1728] py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="mb-10 text-center"><p className="font-heading text-sm font-bold uppercase tracking-[0.2em] text-[#FF6A1A]">{bn ? "শুরু করুন" : "GET STARTED"}</p><h2 className="mt-2 font-heading text-3xl font-bold sm:text-4xl">{bn ? "কীভাবে অ্যাপ ইনস্টল করবেন" : "How to Install the App"}</h2></div>
            <div className="grid gap-4 sm:grid-cols-3">
              {(bn ? [["01","APK ডাউনলোড","উপরের Download APK বাটনে চাপ দিন।"],["02","ইনস্টল অনুমতি","ফোন চাইলে Browser থেকে App install করার অনুমতি দিন।"],["03","ইনস্টল ও লগইন","APK ইনস্টল করে অ্যাপ খুলুন এবং অ্যাকাউন্টে লগইন/রেজিস্টার করুন।"]] : [["01","Download APK","Tap the Download APK button above."],["02","Allow installation","If prompted, allow your browser to install unknown apps."],["03","Install & sign in","Install the APK, open the app, then register or sign in."]]).map(([number,title,description]) => (
                <div key={number} className="rounded-2xl border border-white/10 bg-white/[0.035] p-6"><span className="font-heading text-3xl font-bold text-[#FF6A1A]">{number}</span><h3 className="mt-3 font-heading text-xl font-bold">{title}</h3><p className="mt-2 text-sm leading-7 text-slate-400">{description}</p></div>
              ))}
            </div>
            <div className="mt-8 flex gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm leading-6 text-amber-100/80"><Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" /><p>{bn ? "এই APK Android ফোনের জন্য। ইনস্টল করার আগে নিশ্চিত হও যে ফাইলটি GitHub-এর BANGLAR TOURNAMENTS Release থেকেই ডাউনলোড করছো।" : "This APK is for Android devices. For your safety, only install the file downloaded from the official BANGLAR TOURNAMENTS GitHub Release."}</p></div>
            <div className="mt-10 text-center"><a href={APK_URL} className="btn btn-primary gap-3 px-8" download><Download className="h-5 w-5" />{bn ? "এখনই অ্যাপ ডাউনলোড করুন" : "Download the App Now"}</a></div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

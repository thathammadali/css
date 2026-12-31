'use client';

import React from 'react';
import Image from 'next/image';
import { ArrowRight, LogIn, UserPlus } from 'lucide-react';
import { SemsLogo } from './SemsLogo';

interface AboutAppPageProps {
  isLoggedIn?: boolean;
  onNavigateToLogin: () => void;
  onNavigateToSignup: () => void;
  onExploreAsGuest: () => void;
  onGoToDashboard?: () => void;
}

const STEPS = [
  {
    number: '1',
    title: 'Find a session.',
    description: 'Browse upcoming events, no account needed.',
  },
  {
    number: '2',
    title: 'Register.',
    description: 'Fill in the form and upload your fee slip if the session is paid.',
  },
  {
    number: '3',
    title: 'Attend.',
    description: 'Organisers mark your attendance.',
  },
  {
    number: '4',
    title: 'Get your certificate.',
    description:
      'An admin issues it after attendance, and anyone can verify it online with its code.',
  },
];

const BrandLogos: React.FC<{ sizeClass?: string }> = ({ sizeClass = 'h-10 w-auto' }) => (
  <div className="flex items-center gap-2 shrink-0">
    <div className="bg-white rounded-xl p-1.5 flex items-center justify-center shrink-0">
      <Image
        src="/brand/cs-society-logo.png"
        alt="Computer Science Society logo"
        width={40}
        height={40}
        className={`${sizeClass} object-contain`}
      />
    </div>
    <div className="bg-white rounded-xl p-1.5 flex items-center justify-center shrink-0">
      <Image
        src="/brand/umt-logo.png"
        alt="UMT logo"
        width={40}
        height={40}
        className={`${sizeClass} object-contain`}
      />
    </div>
  </div>
);

export const AboutAppPage: React.FC<AboutAppPageProps> = ({
  isLoggedIn = false,
  onNavigateToLogin,
  onNavigateToSignup,
  onExploreAsGuest,
  onGoToDashboard,
}) => {
  const handleGoToDashboard = onGoToDashboard || onExploreAsGuest;

  return (
    <div
      id="about-app-page"
      className="w-full min-h-screen px-4 sm:px-6 lg:px-8 py-8 max-w-7xl xl:max-w-[1500px] mx-auto flex flex-col justify-between transition-colors duration-300"
    >
      {/* Header */}
      <header className="w-full flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/[0.12] mb-8">
        <div className="flex items-center gap-3 min-w-0">
          <SemsLogo />
          <BrandLogos sizeClass="h-10 w-auto" />
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {isLoggedIn ? (
            <button
              type="button"
              onClick={handleGoToDashboard}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-xs font-inter font-medium text-white transition-all shadow-md cursor-pointer"
            >
              <span>Go to dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-xs font-inter font-medium text-white transition-all shadow-md cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="space-y-16 flex-1">
        {/* Hero */}
        <section className="text-center max-w-4xl mx-auto pt-4 sm:pt-10 space-y-6">
          <div className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-white/[0.08] border border-white/[0.16] text-[12px] font-inter text-[var(--primary-accent)] backdrop-blur-sm shadow-sm">
            <span>Computer Science Society, UMT Sialkot</span>
          </div>

          <div className="space-y-4">
            <h1 className="font-poppins font-semibold text-3xl sm:text-5xl lg:text-6xl text-white tracking-tight leading-[1.15]">
              Sessions and events of the Computer Science Society
            </h1>

            <p className="font-inter text-base sm:text-xl text-[var(--text-secondary)] leading-relaxed max-w-2xl mx-auto">
              Find upcoming sessions, register, upload your fee slip if a session is paid, and receive your certificate after attending.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 pt-2">
            {isLoggedIn ? (
              <button
                id="landing-btn-go-to-dashboard"
                type="button"
                onClick={handleGoToDashboard}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-white font-inter font-semibold text-sm transition-all shadow-lg shadow-[var(--primary-accent)]/20 cursor-pointer active:scale-95"
              >
                <span>Go to dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  id="landing-btn-get-started"
                  type="button"
                  onClick={onNavigateToSignup}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-white font-inter font-semibold text-sm transition-all shadow-lg shadow-[var(--primary-accent)]/20 cursor-pointer active:scale-95"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Get started</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  id="landing-btn-sign-in"
                  type="button"
                  onClick={onNavigateToLogin}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.16] text-white font-inter font-medium text-sm transition-all backdrop-blur-sm cursor-pointer active:scale-95"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign in</span>
                </button>

                <button
                  type="button"
                  onClick={onExploreAsGuest}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.10] text-[var(--text-secondary)] hover:text-white font-inter font-medium text-sm transition-all cursor-pointer active:scale-95"
                >
                  <span>Explore as guest</span>
                </button>
              </>
            )}
          </div>
        </section>

        {/* How it works */}
        <section className="space-y-6 max-w-5xl mx-auto">
          <h2 className="font-poppins font-semibold text-2xl text-white text-center sm:text-left">
            How it works
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {STEPS.map((step) => (
              <div
                key={step.number}
                className="p-5 rounded-2xl bg-white/[0.04] border border-white/[0.10] space-y-3"
              >
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--accent-20)] text-[var(--primary-accent)] font-bold font-mono text-sm">
                  {step.number}
                </span>
                <h3 className="font-poppins font-medium text-base text-white">
                  {step.title}
                </h3>
                <p className="font-inter text-xs text-[var(--text-secondary)] leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="mt-16 pt-6 border-t border-white/[0.12] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-inter text-[var(--text-secondary)]">
        <div className="flex items-center gap-3">
          <BrandLogos sizeClass="h-8 w-auto" />
          <p>Computer Science Society, UMT Sialkot</p>
        </div>

        <div className="flex items-center gap-4">
          {isLoggedIn ? (
            <button
              type="button"
              onClick={handleGoToDashboard}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Go to dashboard
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onNavigateToLogin}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={onNavigateToSignup}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Get started
              </button>
              <button
                type="button"
                onClick={onExploreAsGuest}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Explore as guest
              </button>
            </>
          )}
        </div>
      </footer>
    </div>
  );
};

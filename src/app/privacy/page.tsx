import type { Metadata } from 'next';
import { PageHero } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Privacy statement',
  description: 'How Bay Area Referral Partners collects and uses the information members and visitors share with us.',
};

export default function PrivacyPage() {
  return (
    <>
      <PageHero crumb="Privacy statement" title="Privacy statement" />
      <section className="container-site flex max-w-[760px] flex-col gap-4 py-12">
        <p className="m-0">[Privacy statement to be provided by group leadership.]</p>
        <p className="text-ink-muted m-0">
          Technical facts for that statement: member contact details are visible only to signed-in, approved members, who can also download them (downloads are
          logged); one-to-one notes are private to their author; per-member activity counts are visible only to admins; uploaded photos have location data
          removed before upload. Live chat on the site is provided by Tidio: messages you type in the chat window, and the name and email of signed-in members,
          are stored by Tidio so the support team can reply. Page visits are counted with Vercel Web Analytics, which uses no cookies and does not identify
          visitors: for each visit it records the time, the page address (with sign-in and invite codes removed), the site the visitor came from, an approximate
          location (country, region, city), and the device type, operating system and browser.
        </p>
      </section>
    </>
  );
}

// Interview Guidelines (owner, 2026-12-08): the group's vetting criteria for new member applicants, from the
// "Interview guidelines" paper (Networking Group Member Vetting Criteria). Shown on /interview-guidelines and linked
// from the Interviews pop-up and the emails about interviews. Section 1 is also the Background Check list.

export const interviewGuidelines = {
  title: 'Interview Guidelines',
  subtitle: 'Networking Group Member Vetting Criteria',
  intro: 'A framework for evaluating new member applicants, adaptable to our group.',
  sections: [
    {
      id: 'legitimacy',
      title: '1. Business legitimacy',
      items: [
        'Operating as a real, registered business (license, entity registration, or a track record of working as a sole proprietor)',
        'At least 1–2 years in business, or a clear reason a newer business is a good fit',
        'Professional web presence: website, LinkedIn, Google Business profile',
        'Positive reviews or testimonials, with no unresolved complaints (check the BBB or similar)',
        'Required licenses, insurance, or certifications for their trade',
      ],
    },
    {
      id: 'category',
      title: '2. Category fit',
      items: [
        'Their profession doesn’t overlap with an existing member (if you use category exclusivity)',
        'Their industry fills a gap your group’s referral network needs',
        'Their services complement other members’ businesses',
      ],
    },
    {
      id: 'referrals',
      title: '3. Referral potential',
      items: [
        'Their ideal customer is someone your members can realistically meet',
        'They can clearly explain what makes a good referral for them',
        'They have a basic understanding of how referral networking works',
      ],
    },
    {
      id: 'commitment',
      title: '4. Commitment and availability',
      items: [
        'Can attend meetings consistently, with a clear understanding of your attendance policy',
        'Willing to take on a role (greeter, treasurer, etc.) or contribute to the group',
        'Has time to follow up on referrals and have one-to-one meetings',
        'Understands and agrees to membership dues and fees',
      ],
    },
    {
      id: 'character',
      title: '5. Character and professionalism',
      items: [
        'Gives references from clients or colleagues who can speak to their work and reliability',
        'Communicates promptly and respectfully during the application process',
        'Has a “givers gain” mindset: asks what they can offer, not just what they can get',
        'Shows integrity, with no history of ethical complaints or disputes in the community',
      ],
    },
    {
      id: 'quality',
      title: '6. Quality of work',
      items: [
        'Provides samples, a portfolio, or case studies',
        'Members would feel comfortable putting their own reputation behind this person',
        'Delivers on promises (check references for follow-through)',
      ],
    },
    {
      id: 'culture',
      title: '7. Group culture fit',
      items: [
        'Aligns with your group’s values and tone',
        'Has attended as a guest at least once or twice',
        'Receives a sponsor or recommendation from an existing member',
      ],
    },
  ],
  process: {
    title: 'Suggested process',
    steps: [
      { term: 'Application form', text: 'covering business details, references, and goals' },
      { term: 'Reference checks', text: 'with 2–3 contacts' },
      { term: 'Guest visit', text: 'to observe fit' },
      { term: 'Membership committee review', text: 'ideally scored against a rubric' },
      { term: 'Vote or decision', text: 'with a probationary period (e.g., 90 days) to confirm fit' },
    ],
  },
} as const;

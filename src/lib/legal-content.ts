/**
 * The privacy notice and terms of use, as data so the wording can change without
 * touching markup. Every claim here must stay true of the running system: when a
 * feature, provider or retention period changes, change the text and bump
 * LEGAL_UPDATED in the same change.
 *
 * Facts this text relies on (verified 2026-12-09):
 * - Operator: one independent student developer; no UiTM affiliation.
 * - Hosting: DigitalOcean (no Malaysian region, so data sits outside Malaysia).
 * - Deleting a user cascades to everything they created (prisma/schema.prisma).
 * - Backups rotate after 7 days (studenthub-infrastructure/backup/env.sh).
 * - AI: an external model provider reached through an API gateway
 *   (chatbot-services/.env LLM_*); embeddings stored in our own vector database.
 * - No analytics, advertising or third-party cookies in the client.
 * - No self-service deletion or export yet: both are by email request.
 */

// The address students write to. Published on every page that links these notices.
export const LEGAL_CONTACT_EMAIL = 'cs@studenthub.com'

/** Shown as "Last updated". Bump it whenever the text changes in substance. */
export const LEGAL_UPDATED = '9 December 2026'

export type LegalDoc = 'privacy' | 'terms'

/** A paragraph is a string; a bulleted list is an array of strings. */
export type LegalBlock = string | string[]

export interface LegalSection {
  id: string
  heading: string
  blocks: LegalBlock[]
}

export interface LegalDocument {
  title: string
  summary: string
  sections: LegalSection[]
}

const CONTACT = `email ${LEGAL_CONTACT_EMAIL}`

export const LEGAL: Record<LegalDoc, LegalDocument> = {
  privacy: {
    title: 'Privacy notice',
    summary:
      'What StudentHub collects, why, who else handles it, how long it is kept, and the rights you have over it under Malaysia’s Personal Data Protection Act 2010.',
    sections: [
      {
        id: 'who',
        heading: '1. Who runs StudentHub',
        blocks: [
          'StudentHub is an independent project built and run by a single student developer (“we”, “us”). It is not operated, endorsed or sponsored by Universiti Teknologi MARA (UiTM) or any other university, and your university is not responsible for it.',
          `We decide how your personal data is used and we are responsible for it. For anything in this notice, ${CONTACT}.`,
        ],
      },
      {
        id: 'audience',
        heading: '2. Who it is for',
        blocks: [
          'StudentHub is for university students aged 18 or over, and is built around UiTM students. Please do not sign up if you are under 18. If we learn that an account belongs to someone under 18, or to someone who is not a student, we may close it.',
        ],
      },
      {
        id: 'collect',
        heading: '3. What we collect',
        blocks: [
          'Information you give us when you register or edit your profile:',
          [
            'email address, full name, student ID, programme and year of study',
            'optionally, a bio, a profile picture and up to ten interest tags',
            'your password, which is stored only as a one-way hash: we cannot read it',
          ],
          'Information you create by using StudentHub:',
          [
            'discussions, comments and votes',
            'study files you upload, your bookmarks and your downloads',
            'your points balance and how it changed',
            'mentoring requests, sessions, goals, summaries, reviews and badges',
            'group workspaces you create or join, and the messages you send in them',
            'planner tasks and reminders',
            'reports you file, and reports filed about your content',
            'conversations with the StudentHub assistant',
          ],
          'Information collected automatically:',
          [
            'technical records such as your IP address, browser type and request times, kept in server logs for security and to enforce rate limits',
            'if you turn on push notifications, a delivery address issued by your browser and your browser’s user-agent string',
            'a few items saved in your browser (not cookies): your sign-in token, theme, sidebar preference and whether you turned on push on this device',
          ],
          'We do not use advertising, analytics or tracking cookies, and we do not collect sensitive personal data such as health, religious or biometric information. Please do not post it.',
        ],
      },
      {
        id: 'use',
        heading: '4. How we use it',
        blocks: [
          [
            'to create and secure your account, verify your email address and reset your password',
            'to run the features you use: discussions, the library, mentoring, groups, the planner and notifications',
            'to order discussions and resources using your interest tags, so what is shown first is relevant to you',
            'to run the points system that rewards sharing',
            'to keep the community safe: reviewing reports, removing content and suspending accounts that break the Terms of use',
            'to send notifications: in the app, by email for actions that need you, and by push only if you turn it on for a device',
            'to keep the service working: fixing faults, preventing abuse and restoring from backups',
          ],
          'We use your data only for these purposes. We do not sell it, rent it or use it for advertising.',
        ],
      },
      {
        id: 'ai',
        heading: '5. The StudentHub assistant',
        blocks: [
          'The assistant answers questions using an external AI model. When you use it, your message and the StudentHub content needed to answer it (for example discussions or resources it looks up for you) are sent to that model provider through an API gateway. Both may be located outside Malaysia.',
          'To find relevant content, StudentHub turns posts and resources into numerical representations (“embeddings”) and stores them in our own database.',
          'The assistant can make mistakes. Do not enter passwords, financial details or sensitive personal information into it. Using it is optional: the rest of StudentHub works without it.',
        ],
      },
      {
        id: 'visibility',
        heading: '6. Who can see your information',
        blocks: [
          [
            'Other students: your public profile (name, programme, year, bio, picture, interests and badges), plus the discussions, comments and resources you post.',
            'Members of a group workspace: the messages and activity in that group.',
            'Your mentor or mentee: the contents of your shared mentoring space.',
            'Administrators: account details and content, when they need them to moderate, handle reports or support you.',
          ],
          'Your email address, student ID, points history, planner and notifications are not shown to other students.',
        ],
      },
      {
        id: 'processors',
        heading: '7. Service providers and where your data is stored',
        blocks: [
          'We use a small number of providers to run StudentHub. They handle your data only to provide their service to us:',
          [
            'DigitalOcean, which hosts our servers, databases and uploaded files',
            'an email delivery service, for verification, password-reset and notification emails',
            'the push service of your browser’s maker (such as Google, Mozilla, Apple or Microsoft), which receives notifications in encrypted form and cannot read them',
            'an AI model provider and API gateway, for the assistant (section 5)',
          ],
          'DigitalOcean has no data centre in Malaysia, so your data is stored and processed outside Malaysia. By using StudentHub you consent to this transfer. We choose providers that protect data to a standard comparable to Malaysian law.',
          'We will disclose personal data to authorities only when Malaysian law requires it.',
        ],
      },
      {
        id: 'retention',
        heading: '8. How long we keep it',
        blocks: [
          [
            'Your account and content: for as long as your account exists.',
            'If your account is deleted: your profile and everything you created are permanently deleted, usually within 30 days of your request. Copies in our backups are overwritten within 7 days after that.',
            'Server logs: rotated automatically and kept only for a short period.',
            'Push delivery addresses: removed when you turn push off, and when you sign out of that device. If you turned push on, it resumes when you sign back in on the same device, without asking again. Someone else signing in there does not receive your notifications.',
            'Content removed by moderation may be kept briefly as a record of the report.',
          ],
        ],
      },
      {
        id: 'rights',
        heading: '9. Your rights',
        blocks: [
          'Under the Personal Data Protection Act 2010 you have the right to:',
          [
            'access a copy of the personal data we hold about you',
            'correct data that is inaccurate. You can edit most of your profile yourself',
            'withdraw your consent and have your account deleted',
            'receive your data in a commonly used format, to take elsewhere',
            'limit how we use your data, and opt out of optional processing: push notifications (Settings), the assistant (simply do not use it) and emails that are not about your account',
          ],
          `To make a request, ${CONTACT} from the address registered to your account, so we can confirm it is you. We will reply within 21 days. Requests are free.`,
          'If you are not satisfied with our response, you may complain to the Personal Data Protection Commissioner of Malaysia (Jabatan Perlindungan Data Peribadi).',
        ],
      },
      {
        id: 'security',
        heading: '10. Security',
        blocks: [
          'StudentHub is served only over encrypted connections. Passwords are hashed, databases are on private networks that cannot be reached from the internet, and access to the servers is restricted to the developer.',
          'No system is perfectly secure. If a breach affects your personal data, we will tell you without undue delay and notify the Personal Data Protection Commissioner where the law requires it.',
        ],
      },
      {
        id: 'changes',
        heading: '11. Changes to this notice',
        blocks: [
          'We will update this notice when StudentHub changes. The date at the top shows the latest version. For significant changes we will tell you in the app before they take effect.',
        ],
      },
    ],
  },

  terms: {
    title: 'Terms of use',
    summary:
      'The rules for using StudentHub: who may join, what you may post, how moderation works and what we can and cannot promise.',
    sections: [
      {
        id: 'about',
        heading: '1. About these terms',
        blocks: [
          'These terms are an agreement between you and the independent student developer who runs StudentHub (“we”, “us”). By creating an account or using StudentHub you agree to them and to the Privacy notice.',
          'StudentHub is not operated or endorsed by UiTM or any other university. Your university’s own rules still apply to you while you use it.',
        ],
      },
      {
        id: 'accounts',
        heading: '2. Your account',
        blocks: [
          [
            'You must be 18 or over and a university student.',
            'Give accurate details, including your own name and student ID. Do not impersonate anyone.',
            'Keep one account only, and keep your password private. You are responsible for what happens under your account; tell us straight away if you think someone else has used it.',
          ],
        ],
      },
      {
        id: 'conduct',
        heading: '3. Community rules',
        blocks: [
          'StudentHub is meant to be a safe place to ask for help. Do not:',
          [
            'harass, bully, threaten or discriminate against anyone',
            'post hateful, sexual, violent or otherwise harmful content',
            'share someone else’s personal information without their permission',
            'post spam, scams, advertising or misleading content',
            'upload malware, or try to break, overload, scrape or get around the limits and security of the service',
            'use StudentHub for anything unlawful in Malaysia',
          ],
        ],
      },
      {
        id: 'integrity',
        heading: '4. Academic integrity',
        blocks: [
          'StudentHub is for learning together, not for cheating. Do not share or ask for answers to an assessment while it is running, offer or buy assignment-writing services, or help anyone break your university’s academic rules. Your university may act on misconduct independently of us.',
        ],
      },
      {
        id: 'content',
        heading: '5. What you post',
        blocks: [
          'You keep ownership of what you post. You give us a non-exclusive, free licence to store, display and share it within StudentHub so the service can work. This licence ends when your content is deleted, except for copies other students have already downloaded.',
          'Only upload material you have the right to share. Lecture slides, textbooks and past papers may be protected by copyright. If you have permission, say so in the description. If you believe something on StudentHub infringes your copyright, ' +
            `${CONTACT} with details and we will review it promptly.`,
        ],
      },
      {
        id: 'points',
        heading: '6. Points',
        blocks: [
          'Points reward sharing: uploads earn them and some downloads cost them. Points have no monetary value, cannot be bought, sold, transferred or exchanged for cash, and may be adjusted, reset or removed if they were gained through abuse or if the system changes.',
        ],
      },
      {
        id: 'mentoring',
        heading: '7. Mentoring',
        blocks: [
          'Mentors are fellow students who volunteer their time. They are not university staff, tutors or counsellors, and their advice is not professional advice. Report anything that makes you uncomfortable using the safety tools in your mentoring space.',
          'StudentHub is not an emergency or counselling service. If you or someone else is in danger, call 999. For support, contact your university’s counselling unit.',
        ],
      },
      {
        id: 'assistant',
        heading: '8. The assistant',
        blocks: [
          'Answers from the StudentHub assistant are generated by AI and may be wrong, incomplete or out of date. Check anything important against your course material or lecturer. You are responsible for how you use its answers.',
        ],
      },
      {
        id: 'moderation',
        heading: '9. Moderation',
        blocks: [
          'Anyone can report content that breaks these terms. Administrators review reports and may remove content, restrict features, suspend an account for a period or close it. We try to act fairly and in proportion, and you will see the outcome of reports you file.',
          `If you think a decision about you was wrong, ${CONTACT} and we will look at it again.`,
        ],
      },
      {
        id: 'availability',
        heading: '10. Availability',
        blocks: [
          'StudentHub is run by one student, not a company. We may change, pause or stop features, or the whole service, and it may sometimes be unavailable. We will give notice in the app before closing the service where we reasonably can.',
        ],
      },
      {
        id: 'liability',
        heading: '11. Disclaimer and liability',
        blocks: [
          'StudentHub is provided “as is”, without any promise that it will be error-free, always available, or that content posted by students is accurate. To the extent Malaysian law allows, we are not liable for indirect or consequential loss, or for content and conduct of other users. Nothing in these terms limits liability that cannot be limited by law.',
        ],
      },
      {
        id: 'ending',
        heading: '12. Ending your account',
        blocks: [
          `You can stop using StudentHub at any time. To delete your account and everything you created, ${CONTACT} from the address registered to your account. We may close accounts that seriously or repeatedly break these terms.`,
        ],
      },
      {
        id: 'law',
        heading: '13. Changes and governing law',
        blocks: [
          'We may update these terms. For significant changes we will tell you in the app before they take effect; continuing to use StudentHub afterwards means you accept them. These terms are governed by the laws of Malaysia.',
        ],
      },
    ],
  },
}

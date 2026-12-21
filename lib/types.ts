// Firestore database types and schemas
export interface User {
  uid: string
  email: string
  displayName: string
  photoURL?: string
  accountType: 'free' | 'premium' // free or premium
  createdAt: number
  updatedAt: number
  bio?: string
  // The three fields below are server-controlled. Firestore rules forbid the
  // client from changing accountType, tier and totalEarnings after creation.
  totalEarnings: number
  tier: 'creator' | 'standard' | 'premium' // tier for permissions
  // Set by the user during onboarding. Not an entitlement: it only records interest.
  premiumInterest?: boolean
  onboardingCompleted?: boolean
}

// Fields a signed-in user may write on their own profile (mirrors firestore.rules).
export type EditableUserFields = Pick<
  User,
  'displayName' | 'photoURL' | 'bio' | 'premiumInterest' | 'onboardingCompleted'
>

export type TemplateSource = 'builder' | 'latex' | 'ai'

// Position of one element on a page (units are percent of the page box, 0-100)
export interface ElementPosition {
  x?: number
  y?: number
  width?: number
  fontSize?: number // pt
  hidden?: boolean
  align?: 'left' | 'center' | 'right' // text alignment (used by 'chapter-title')
}

// Elements whose position can be customised (cover: title, subtitle, author;
// chapter-title applies to every chapter heading: align plus y offset).
export const POSITION_KEYS = ['title', 'subtitle', 'author', 'chapter-title'] as const
export type PositionKey = (typeof POSITION_KEYS)[number]

export interface Template {
  id: string
  creatorId: string // User UID who created it
  creatorName?: string // Denormalised display name (profiles are private)
  name: string
  description: string
  category: string
  coverStyle: 'classic' | 'modern' | 'bold' | 'elegant' | 'technical' | 'creative'
  fonts: {
    heading: string
    body: string
  }
  accentColor: string
  accentBg: string
  defaultContent: {
    title: string
    author: string
    subtitle: string
    chapters: Array<{
      id: string
      title: string
      content: string
    }>
  }
  latex?: string // Optional LaTeX code if user provided it
  source?: TemplateSource // How the template was authored (default 'builder')
  // Default element layout (keys such as 'title', 'subtitle', 'author', 'chapter-title')
  elementPositions?: Record<string, ElementPosition>
  lastUsageProjectId?: string // Internal: ties a usageCount increment to a usage log (rules)
  isPublished: boolean // Can others use it?
  usageCount: number // Track how many times it's been used
  revenuePercentage: number // % creator gets from each use (0-100)
  tags: string[]
  createdAt: number
  updatedAt: number
  version: number // For versioning and updates
}

// templates/{templateId}/usage/{userId} (older documents: {userId}_{projectId})
export interface TemplateUsage {
  id: string
  templateId: string
  userId: string // User who used the template
  creatorId: string // Template creator
  projectId?: string // First project the user started from the template
  usedAt: number
  ebookTitle: string
}

// revenue/{id}: written only by trusted server code (client writes are denied)
export interface TemplateRevenue {
  id: string
  templateId: string
  creatorId: string
  month: string // YYYY-MM format
  usageCount: number
  revenuePercentage: number
  estimatedEarnings: number
  status: 'pending' | 'paid'
}

// templates/{templateId}/suggestions/{id}
export interface TemplateSuggestion {
  id: string
  templateId: string
  suggestedBy: string // UID of the suggesting user
  suggestedByName?: string
  creatorId: string // UID of the template creator (copied from the template)
  title: string
  description: string
  changes: string
  // Optional machine-applicable change (see lib/suggestion-patch.ts). Applied by the
  // creator on approval after sanitising.
  patch?: Record<string, unknown>
  status: 'pending' | 'approved' | 'rejected'
  createdAt: number
  resolvedAt?: number
}

export interface UserProject {
  id: string
  userId: string
  templateId: string
  templateSource?: 'builtin' | 'user' // builtin ids come from lib/templates.ts
  title: string
  author: string
  subtitle: string
  chapters: Array<{
    id: string
    title: string
    content: string
  }>
  customizations?: Record<string, unknown> // User's custom edits to template
  elementPositions?: Record<string, ElementPosition> // Per-copy layout overrides
  createdAt: number
  updatedAt: number
  status: 'draft' | 'published'
}

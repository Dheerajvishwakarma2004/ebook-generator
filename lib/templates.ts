export interface EBookTemplate {
  id: string
  name: string
  description: string
  category: string
  /** Print accent, used on the white pages of the compiled book */
  accentColor: string
  /** Optional accent for the dark app UI. Falls back to a lightened accentColor (see accentOnDark). */
  darkAccent?: string
  accentBg: string
  coverStyle: 'classic' | 'modern' | 'bold' | 'elegant' | 'technical' | 'creative'
  fonts: {
    heading: string
    body: string
  }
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
}

export interface EBook {
  title: string
  author: string
  subtitle?: string
  chapters: Array<{
    id: string
    title: string
    content: string
  }>
  templateId?: string
}

export const templates: EBookTemplate[] = [
  {
    id: 'classic-novel',
    name: 'Classic Novel',
    description: 'Timeless serif typography with elegant chapter openings. Perfect for fiction and literary works.',
    category: 'Fiction',
    accentColor: '#8B7355',
    accentBg: 'from-amber-950 to-amber-900',
    coverStyle: 'classic',
    fonts: {
      heading: 'Libre Baskerville, Georgia, serif',
      body: 'Libre Baskerville, Georgia, serif',
    },
    defaultContent: {
      title: 'The Untold Story',
      author: 'Your Name',
      subtitle: 'A Novel',
      chapters: [
        {
          id: '1',
          title: 'Chapter One',
          content: 'The lamp in the harbour office had been burning since dusk, and Elena Marsh was the only one who noticed it. The story begins here, on an ordinary night that would prove to be anything but ordinary.\n\nWrite your opening paragraphs here. Set the scene, introduce your protagonist, and draw the reader into your world.',
        },
        {
          id: '2',
          title: 'Chapter Two',
          content: 'Continue your narrative here. Develop your characters, build tension, and advance the plot.\n\nEach chapter should move the story forward while deepening the reader\'s connection to your characters.',
        },
      ],
    },
  },
  {
    id: 'modern-minimal',
    name: 'Modern Minimal',
    description: 'Clean sans-serif design with generous whitespace. Ideal for contemporary non-fiction and essays.',
    category: 'Non-Fiction',
    accentColor: '#2563EB',
    accentBg: 'from-blue-950 to-slate-900',
    coverStyle: 'modern',
    fonts: {
      heading: 'Inter, system-ui, sans-serif',
      body: 'Inter, system-ui, sans-serif',
    },
    defaultContent: {
      title: 'Clear Thinking',
      author: 'Your Name',
      subtitle: 'A Guide to Modern Ideas',
      chapters: [
        {
          id: '1',
          title: 'Introduction',
          content: 'In a world of information overload, clarity of thought has become the most valuable skill. This book explores how to think more clearly and communicate more effectively.\n\nReplace this text with your introduction. Outline the problem you are solving and why the reader should care.',
        },
        {
          id: '2',
          title: 'The Foundation',
          content: 'Every great idea starts with a solid foundation. In this chapter, we explore the building blocks of clear thinking.\n\nAdd your content here. Use short paragraphs and direct language for maximum impact.',
        },
        {
          id: '3',
          title: 'Putting It Into Practice',
          content: 'Theory without practice is empty. Here we bridge the gap between understanding and action.\n\nProvide practical examples, exercises, or frameworks the reader can apply immediately.',
        },
      ],
    },
  },
  {
    id: 'academic-textbook',
    name: 'Academic Textbook',
    description: 'Formal structure with numbered sections and clear hierarchy. Built for educational and scholarly content.',
    category: 'Academic',
    accentColor: '#166534',
    accentBg: 'from-green-950 to-emerald-950',
    coverStyle: 'elegant',
    fonts: {
      heading: 'Inter, system-ui, sans-serif',
      body: 'Merriweather, Georgia, serif',
    },
    defaultContent: {
      title: 'Principles of Modern Science',
      author: 'Your Name, Ph.D.',
      subtitle: 'An Introduction',
      chapters: [
        {
          id: '1',
          title: '1. Foundations and Core Concepts',
          content: 'This chapter introduces the fundamental concepts and theoretical framework that underpin the subject matter. We begin with a historical overview before diving into the core principles.\n\nLearning Objectives:\n- Understand the basic terminology\n- Identify key historical milestones\n- Apply foundational concepts to simple problems',
        },
        {
          id: '2',
          title: '2. Methods and Methodology',
          content: 'A rigorous understanding of methodology is essential for any serious study. This chapter covers the primary research methods used in the field.\n\nKey Topics:\n- Qualitative vs. Quantitative approaches\n- Experimental design\n- Data collection and analysis',
        },
        {
          id: '3',
          title: '3. Advanced Topics',
          content: 'Building on the foundations from previous chapters, we now explore more complex and nuanced aspects of the subject.\n\nThis chapter assumes familiarity with the concepts introduced in Chapters 1 and 2.',
        },
      ],
    },
  },
  {
    id: 'technical-manual',
    name: 'Technical Manual',
    description: 'Structured layout with code-friendly formatting. Designed for documentation, guides, and technical writing.',
    category: 'Technical',
    accentColor: '#9333EA',
    accentBg: 'from-violet-950 to-slate-950',
    coverStyle: 'technical',
    fonts: {
      heading: 'Source Code Pro, monospace',
      body: 'Inter, system-ui, sans-serif',
    },
    defaultContent: {
      title: 'Developer Handbook',
      author: 'Your Name',
      subtitle: 'Complete Reference Guide v1.0',
      chapters: [
        {
          id: '1',
          title: 'Getting Started',
          content: 'Welcome to the Developer Handbook. This guide provides everything you need to get up and running quickly.\n\nPrerequisites:\n- Basic programming knowledge\n- A modern development environment\n- Familiarity with command-line tools\n\nInstallation:\nFollow the steps below to install and configure your environment.',
        },
        {
          id: '2',
          title: 'Core Architecture',
          content: 'Understanding the architecture is crucial for building robust applications. This chapter breaks down the system into its core components.\n\nSystem Overview:\nThe architecture follows a modular design pattern with clear separation of concerns between the data layer, business logic, and presentation layer.',
        },
        {
          id: '3',
          title: 'API Reference',
          content: 'This chapter provides a comprehensive reference for all available APIs and their parameters.\n\nAuthentication:\nAll API requests require a valid authentication token. Tokens can be obtained through the /auth endpoint.\n\nEndpoints:\nDocument your API endpoints, parameters, and response formats here.',
        },
      ],
    },
  },
  {
    id: 'memoir',
    name: 'Personal Memoir',
    description: 'Warm, inviting typography with an intimate feel. Perfect for memoirs, biographies, and personal stories.',
    category: 'Biography',
    accentColor: '#B45309',
    accentBg: 'from-orange-950 to-stone-950',
    coverStyle: 'creative',
    fonts: {
      heading: 'Playfair Display, Georgia, serif',
      body: 'Merriweather, Georgia, serif',
    },
    defaultContent: {
      title: 'Looking Back',
      author: 'Your Name',
      subtitle: 'A Memoir',
      chapters: [
        {
          id: '1',
          title: 'The Beginning',
          content: 'Every life has a beginning, and mine started in the most unexpected way. The earliest memory I carry is the sound of rain on a tin roof, a melody that still brings me comfort decades later.\n\nWrite about your earliest memories, the place you grew up, and the people who shaped your early years.',
        },
        {
          id: '2',
          title: 'Turning Points',
          content: 'Life rarely follows the path we imagine for ourselves. The moments that define us are often the ones we never saw coming.\n\nShare the pivotal moments that changed the course of your life. Be honest, be vulnerable, be real.',
        },
      ],
    },
  },
  {
    id: 'business-report',
    name: 'Business Report',
    description: 'Corporate and professional with clean data presentation. Suited for reports, whitepapers, and proposals.',
    category: 'Business',
    accentColor: '#0F766E',
    accentBg: 'from-teal-950 to-slate-950',
    coverStyle: 'bold',
    fonts: {
      heading: 'Inter, system-ui, sans-serif',
      body: 'Inter, system-ui, sans-serif',
    },
    defaultContent: {
      title: 'Annual Strategy Report',
      author: 'Your Organization',
      subtitle: 'Fiscal Year 2026',
      chapters: [
        {
          id: '1',
          title: 'Executive Summary',
          content: 'This report provides a comprehensive overview of the organization\'s performance, strategic initiatives, and forward-looking projections for the coming fiscal year.\n\nKey Highlights:\n- Revenue growth (add your year-over-year percentage)\n- Successful launch of new product lines\n- Expansion into three new markets',
        },
        {
          id: '2',
          title: 'Market Analysis',
          content: 'The market landscape has evolved significantly over the past year. This chapter examines current trends, competitive dynamics, and emerging opportunities.\n\nMarket Size and Growth:\nProvide data and analysis about your target market, growth trajectories, and key drivers.',
        },
        {
          id: '3',
          title: 'Strategic Recommendations',
          content: 'Based on the analysis presented in previous chapters, we recommend the following strategic priorities for the coming year.\n\nPriority 1: Innovation\nPriority 2: Market Expansion\nPriority 3: Operational Excellence\n\nDetail each recommendation with supporting evidence and implementation timelines.',
        },
      ],
    },
  },
  {
    id: 'poetry-collection',
    name: 'Poetry Collection',
    description: 'Airy layout and refined display type for verse, haiku and short lyrical pieces.',
    category: 'Poetry',
    accentColor: '#9D174D',
    accentBg: 'from-rose-950 to-neutral-950',
    coverStyle: 'elegant',
    fonts: { heading: 'Playfair Display, Georgia, serif', body: 'Lora, Georgia, serif' },
    defaultContent: {
      title: 'Salt and Lantern Light',
      author: 'Your Name',
      subtitle: 'Poems',
      chapters: [
        { id: '1', title: 'I. Morning Tide', content: 'The sea unlaces its grey shoes\nand leaves them on the sand.\nGulls read the headlines in the foam,\nand the day begins by hand.\n\nWrite one poem per page. A single line break keeps a verse together, a blank line starts a new stanza.' },
        { id: '2', title: 'II. Lantern Hours', content: 'We kept a small light in the window\nfor whoever might still be walking.\nNobody came, and still it burned,\nwhich is its own kind of talking.\n\nReplace these verses with your own.' },
        { id: '3', title: 'III. Small Weather', content: 'A haiku for rain:\nthe roof learns a quiet drum,\nthe street drinks, and sleeps.\n\nTry short forms here: haiku, couplets, a single sharp image.' },
      ],
    },
  },
  {
    id: 'childrens-story',
    name: "Children's Story",
    description: 'Friendly rounded type and a playful cover for picture-book style stories and bedtime tales.',
    category: "Children's",
    accentColor: '#EA580C',
    accentBg: 'from-orange-900 to-yellow-900',
    coverStyle: 'creative',
    fonts: { heading: 'Nunito, system-ui, sans-serif', body: 'Nunito, system-ui, sans-serif' },
    defaultContent: {
      title: 'Pip and the Moonlit Pond',
      author: 'Your Name',
      subtitle: 'A Bedtime Story',
      chapters: [
        { id: '1', title: 'The Little Frog Who Couldn\'t Sleep', content: 'Pip the frog sat on his favourite lily pad. The moon was big and round, and the pond was very, very quiet.\n\n"Why is everyone asleep?" Pip whispered. "I am not sleepy at all!"\n\nKeep sentences short and sounds playful. Read it aloud as you write.' },
        { id: '2', title: 'A Visitor at Midnight', content: 'Splash! A tiny firefly landed on Pip\'s nose.\n\n"Hello," said the firefly. "Would you like to see something wonderful?"\n\nIntroduce a friendly helper and a small problem to solve.' },
        { id: '3', title: 'Goodnight, Pond', content: 'Pip yawned a great big yawn. The stars blinked, one by one, and the pond hummed a slow lullaby.\n\n"Goodnight, moon," said Pip. "Goodnight, pond."\n\nThe End.' },
      ],
    },
  },
  {
    id: 'cookbook',
    name: 'Cookbook',
    description: 'Warm, readable recipes with ingredient and method sections. Great for family and themed collections.',
    category: 'Cooking',
    accentColor: '#B91C1C',
    accentBg: 'from-red-950 to-stone-950',
    coverStyle: 'modern',
    fonts: { heading: 'Playfair Display, Georgia, serif', body: 'Lora, Georgia, serif' },
    defaultContent: {
      title: 'Kitchen Table Favourites',
      author: 'Your Name',
      subtitle: 'Simple Recipes for Every Day',
      chapters: [
        { id: '1', title: 'Breakfast and Brunch', content: 'Lemon Ricotta Pancakes\nServes 4 | Prep 10 min | Cook 15 min\n\nIngredients:\n- 1 cup ricotta\n- 3 eggs\n- 1/2 cup flour\n- Zest of 1 lemon\n- Butter for the pan\n\nMethod:\n1. Whisk the ricotta, eggs and lemon zest.\n2. Fold in the flour until just combined.\n3. Cook spoonfuls in butter until golden on both sides.' },
        { id: '2', title: 'Soups and Salads', content: 'Roasted Tomato Soup\nServes 6 | Prep 15 min | Cook 40 min\n\nIngredients:\n- 1.5 kg ripe tomatoes\n- 1 onion\n- 4 cloves garlic\n- Olive oil, salt and pepper\n\nMethod:\n1. Roast everything at 200 C for 30 minutes.\n2. Blend until smooth and season to taste.' },
        { id: '3', title: 'Sweet Endings', content: 'Add your favourite desserts here. Give each recipe a title, a one-line description, timings, ingredients and numbered steps.\n\nTip: note substitutions and storage advice at the end of each recipe.' },
      ],
    },
  },
  {
    id: 'self-help-workbook',
    name: 'Self-Help Workbook',
    description: 'Bold, motivating layout with exercises and reflection prompts for coaches and course creators.',
    category: 'Self-Help',
    accentColor: '#C2410C',
    accentBg: 'from-orange-950 to-zinc-950',
    coverStyle: 'bold',
    fonts: { heading: 'Inter, system-ui, sans-serif', body: 'Lora, Georgia, serif' },
    defaultContent: {
      title: 'The 30 Day Reset',
      author: 'Your Name',
      subtitle: 'A Practical Workbook',
      chapters: [
        { id: '1', title: 'Start Where You Are', content: 'Change begins with an honest look at today. This week you will map your habits without judging them.\n\nExercise 1: List three things that drain your energy and three that restore it.\n\nReflection: What would a better week look like?' },
        { id: '2', title: 'Build a Tiny Habit', content: 'Small actions repeated daily beat big plans abandoned by Friday.\n\nExercise 2: Choose one habit that takes under two minutes. Attach it to something you already do each day.\n\nReflection: What might get in the way, and how will you handle it?' },
        { id: '3', title: 'Review and Next Steps', content: 'Look back over the past 30 days. Celebrate what worked and adjust what did not.\n\nExercise 3: Write one commitment for the next month.' },
      ],
    },
  },
  {
    id: 'fantasy-saga',
    name: 'Fantasy and Sci-Fi Saga',
    description: 'Dramatic display type and a centred, ornamental cover for epic worlds and long series.',
    category: 'Fantasy',
    accentColor: '#6D28D9',
    accentBg: 'from-indigo-950 to-purple-950',
    coverStyle: 'classic',
    fonts: { heading: 'Cormorant Garamond, Georgia, serif', body: 'Merriweather, Georgia, serif' },
    defaultContent: {
      title: 'The Ember Crown',
      author: 'Your Name',
      subtitle: 'Book One of the Ashfall Saga',
      chapters: [
        { id: '1', title: 'Prologue: The Last Beacon', content: 'On the night the final beacon failed, the mountain kingdom of Vael fell silent. Only Isolde, keeper of the cold flame, saw the stars rearrange themselves above the citadel.\n\nOpen with a hook that hints at the stakes and the strangeness of your world.' },
        { id: '2', title: 'Chapter One: The Road to Karn', content: 'Three days of walking had taught Tobin one thing: the maps were wrong. The valley should have been green. Instead, ash drifted over the road like slow grey snow.\n\nIntroduce your hero, their goal, and the first obstacle.' },
        { id: '3', title: 'Chapter Two: What the Machines Remember', content: 'Beneath the ruined observatory, something old was still listening.\n\nBlend the genres: let magic and machinery share a page.' },
      ],
    },
  },
  {
    id: 'whitepaper',
    name: 'Whitepaper',
    description: 'Authoritative structure for research-backed papers, case studies and thought leadership.',
    category: 'Business',
    accentColor: '#1D4ED8',
    accentBg: 'from-blue-950 to-zinc-950',
    coverStyle: 'technical',
    fonts: { heading: 'Inter, system-ui, sans-serif', body: 'Merriweather, Georgia, serif' },
    defaultContent: {
      title: 'The State of Remote Collaboration',
      author: 'Your Company',
      subtitle: 'A Research Whitepaper',
      chapters: [
        { id: '1', title: 'Abstract', content: 'This paper examines how distributed teams coordinate work, and which practices correlate with faster delivery and lower turnover.\n\nSummarise the problem, method and main finding in under 150 words.' },
        { id: '2', title: 'Findings', content: 'Teams that documented decisions in writing resolved disputes 40 percent faster in our sample (replace with your own data).\n\nPresent each finding with its evidence, then state what it means for the reader.' },
        { id: '3', title: 'Recommendations', content: 'Based on the findings we recommend three actions:\n- Adopt written decision records\n- Set explicit response-time expectations\n- Review tooling every quarter\n\nEnd with a clear call to action and contact details.' },
      ],
    },
  },
  {
    id: 'study-guide',
    name: 'Study Guide',
    description: 'Scannable summaries, key terms and practice questions for courses and exam preparation.',
    category: 'Education',
    accentColor: '#0369A1',
    accentBg: 'from-sky-950 to-slate-950',
    coverStyle: 'modern',
    fonts: { heading: 'Nunito, system-ui, sans-serif', body: 'Inter, system-ui, sans-serif' },
    defaultContent: {
      title: 'Biology 101 Study Guide',
      author: 'Your Name',
      subtitle: 'Midterm Edition',
      chapters: [
        { id: '1', title: 'Unit 1: Cells', content: 'Key Terms:\n- Nucleus: stores genetic material\n- Mitochondria: produces energy (ATP)\n- Membrane: controls what enters and leaves\n\nSummary:\nAll living things are made of cells, the basic unit of life.\n\nPractice Question: Which organelle is called the powerhouse of the cell?' },
        { id: '2', title: 'Unit 2: Genetics', content: 'Key Terms:\n- Gene, allele, genotype, phenotype\n\nSummary:\nTraits are inherited through DNA. Punnett squares predict the probability of offspring traits.\n\nPractice Question: A cross between Aa and Aa produces what ratio of genotypes?' },
        { id: '3', title: 'Exam Tips', content: 'Review a little every day instead of cramming. Teach each concept aloud to a friend. Practise with past papers under timed conditions.' },
      ],
    },
  },
  {
    id: 'portfolio-lookbook',
    name: 'Portfolio Lookbook',
    description: 'High-contrast, minimal pages to showcase projects, case studies and creative work.',
    category: 'Design',
    accentColor: '#0F172A',
    darkAccent: '#CBD5E1',
    accentBg: 'from-slate-900 to-black',
    coverStyle: 'bold',
    fonts: { heading: 'Playfair Display, Georgia, serif', body: 'Inter, system-ui, sans-serif' },
    defaultContent: {
      title: 'Selected Work 2026',
      author: 'Your Studio',
      subtitle: 'Brand, Product and Editorial Design',
      chapters: [
        { id: '1', title: 'About the Studio', content: 'We are a small team that designs identities, products and publications for people who care about craft.\n\nIntroduce yourself in a few confident sentences.' },
        { id: '2', title: 'Case Study: Harbour Coffee', content: 'The brief: a name, a look and a menu for a neighbourhood roastery.\n\nApproach: warm paper tones, a hand-cut wordmark and a menu that reads like a field guide.\n\nResult: a 35 percent lift in repeat visits (replace with your numbers).' },
        { id: '3', title: 'Contact', content: 'hello@example.com\n\nAvailable for commissions from next quarter.' },
      ],
    },
  },
]

// ----- Accent contrast -----
// accentOnDark was used by the former dark UI; the light UI shows accents only on book covers.
export const DARK_SURFACES = ['#141418', '#09090b'] as const
export const MIN_CONTRAST = 4.5 // WCAG AA, normal text

function channels(hex: string): [number, number, number] {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: string, b: string): number {
  const x = relativeLuminance(a)
  const y = relativeLuminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

const readableOnDark = (hex: string) => DARK_SURFACES.every((bg) => contrastRatio(hex, bg) >= MIN_CONTRAST)

/** Accent to use for text and swatches on the dark UI. The print accent is unchanged. */
export function accentOnDark(t: { accentColor: string; darkAccent?: string }): string {
  if (t.darkAccent && readableOnDark(t.darkAccent)) return t.darkAccent
  const base = channels(t.accentColor)
  // Mix towards white in small steps until the accent is readable on every dark surface
  for (let step = 0; step <= 20; step++) {
    const mix = step / 20
    const hex = toHex(base.map((v) => v + (255 - v) * mix) as [number, number, number])
    if (readableOnDark(hex)) return step === 0 ? t.accentColor : hex
  }
  return '#FFFFFF'
}

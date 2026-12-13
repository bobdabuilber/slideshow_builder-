export const PILLAR_FILES = ["01-hook.png", "02-money.png", "03-creativity.png", "04-mind.png", "05-body.png"] as const

export type PillarSlotDef = {
  key: string
  label: string
  source: "pinterest" | "upload"
  queries: string[]
  cropX?: number
  cropY?: number
}

export type PillarSlideDef = {
  position: number
  file: (typeof PILLAR_FILES)[number]
  layout: "hook" | "grid"
  headline: string
  subtitle: string
  slots: PillarSlotDef[]
}

export const FOUR_PILLARS: { id: "four-pillars"; name: string; slides: PillarSlideDef[] } = {
  id: "four-pillars",
  name: "Four Pillars",
  slides: [
    {
      position: 1,
      file: "01-hook.png",
      layout: "hook",
      headline: "10/10 habits to get dangerously over-educated",
      subtitle: "(niche version)",
      slots: [
        {
          key: "portrait",
          label: "",
          source: "upload",
          cropY: 0.4,
          queries: [
            "young man talking to camera apartment",
            "casual guy filming at home natural light",
            "smartphone talking head indoor portrait",
          ],
        },
        {
          key: "study",
          label: "",
          source: "pinterest",
          queries: [
            "person studying intensely at a desk dark academia",
            "student writing at desk late night photography",
            "focused studying desk lamp cinematic",
          ],
        },
        {
          key: "reading-collage",
          label: "",
          source: "pinterest",
          queries: [
            "person reading books academic photography",
            "reading papers at a desk cinematic",
            "student reading textbook warm lamp",
          ],
        },
        {
          key: "papers",
          label: "",
          source: "pinterest",
          queries: [
            "room filled with notebooks and research papers",
            "desk covered in study notes dark academia",
            "scattered academic papers and books photography",
          ],
        },
      ],
    },
    {
      position: 2,
      file: "02-money.png",
      layout: "grid",
      headline: "One for making money.",
      subtitle: "",
      slots: [
        {
          key: "investing",
          label: "Investing",
          source: "pinterest",
          queries: ["investing laptop trading charts aesthetic", "stock market laptop coffee desk", "trading setup lifestyle photography"],
        },
        {
          key: "coding",
          label: "Coding/AI",
          source: "pinterest",
          queries: ["dark coding desk setup", "programmer dual monitor setup aesthetic", "late night software developer workspace"],
        },
        {
          key: "content",
          label: "Content creation",
          source: "pinterest",
          queries: ["content creator laptop camera aesthetic", "video creator editing cafe", "camera laptop content creation workspace"],
        },
        {
          key: "selling",
          label: "Selling",
          source: "pinterest",
          queries: ["small business packaging orders aesthetic", "ecommerce shipping parcels", "entrepreneur packing customer orders"],
        },
      ],
    },
    {
      position: 3,
      file: "03-creativity.png",
      layout: "grid",
      headline: "One for your creativity.",
      subtitle: "",
      slots: [
        {
          key: "designing",
          label: "Designing",
          source: "pinterest",
          queries: ["graphic designer laptop workspace aesthetic", "figma website design desk", "designer sketchbook laptop"],
        },
        {
          key: "editing",
          label: "Editing",
          source: "pinterest",
          queries: ["dark video editing setup", "davinci resolve editing timeline aesthetic", "cinematic video editor workspace"],
        },
        {
          key: "chess",
          label: "Brain games",
          source: "pinterest",
          queries: ["chess board dark academia aesthetic", "playing chess cinematic photography", "chess game warm lighting"],
        },
        {
          key: "craft",
          label: "Random skills",
          source: "pinterest",
          queries: ["woodworking workshop aesthetic", "learning craftsmanship photography", "young man working in wood workshop"],
        },
      ],
    },
    {
      position: 4,
      file: "04-mind.png",
      layout: "grid",
      headline: "One for your mind.",
      subtitle: "",
      slots: [
        {
          key: "journaling",
          label: "Journaling",
          source: "pinterest",
          queries: ["handwritten journal wooden desk aesthetic", "morning journaling notebook", "dark academia journal photography"],
        },
        {
          key: "reading",
          label: "Reading",
          source: "pinterest",
          queries: ["reading book coffee dark aesthetic", "open book warm desk lighting", "late night reading aesthetic"],
        },
        {
          key: "studying",
          label: "Studying",
          source: "pinterest",
          queries: ["university library study aesthetic", "dark academia study desk", "studying books laptop library"],
        },
        {
          key: "languages",
          label: "Learning new languages",
          source: "pinterest",
          queries: ["language learning handwritten notes", "duolingo laptop notebook aesthetic", "studying foreign language vocabulary"],
        },
      ],
    },
    {
      position: 5,
      file: "05-body.png",
      layout: "grid",
      headline: "One for your body.",
      subtitle: "",
      slots: [
        {
          key: "sports",
          label: "Sports",
          source: "pinterest",
          queries: ["boxing training dark gym aesthetic", "athlete training at night", "sports training cinematic photography"],
        },
        {
          key: "gym",
          label: "Gym",
          source: "pinterest",
          queries: ["dark gym dumbbells aesthetic", "empty gym nighttime photography", "weightlifting gym discipline aesthetic"],
        },
        {
          key: "running",
          label: "Running",
          source: "pinterest",
          queries: ["early morning running aesthetic", "running track nighttime photography", "runner training cinematic photography"],
        },
        { key: "hermit", label: "Hermit app", source: "upload", queries: [] },
      ],
    },
  ],
}

export function sortPillarSlots<T extends { slide_position: number; slot_key: string }>(slots: T[]) {
  const order = new Map<string, number>()
  for (const slide of FOUR_PILLARS.slides) {
    slide.slots.forEach((slot, index) => order.set(`${slide.position}:${slot.key}`, index))
  }
  return [...slots].sort((a, b) => {
    if (a.slide_position !== b.slide_position) return a.slide_position - b.slide_position
    return (order.get(`${a.slide_position}:${a.slot_key}`) ?? 0) - (order.get(`${b.slide_position}:${b.slot_key}`) ?? 0)
  })
}

export function pillarSlide(position: number) {
  const slide = FOUR_PILLARS.slides.find((entry) => entry.position === position)
  if (!slide) throw new Error(`Four Pillars has no slide ${position}.`)
  return slide
}

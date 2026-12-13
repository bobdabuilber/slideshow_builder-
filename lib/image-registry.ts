export type ImageSourceKind = "pinterest" | "hermit"

export type ImageSpec = {
  id: string
  key: string
  slide: number
  label: string
  category: string
  source: ImageSourceKind
  requiredSubject: string
  queries: string[]
}

export const IMAGE_REGISTRY: ImageSpec[] = [
  {
    id: "slide-01-portrait",
    key: "portrait",
    slide: 1,
    label: "Portrait",
    category: "male-aesthetic",
    source: "pinterest",
    requiredSubject:
      "A young adult man whose face is visible in a candid lifestyle portrait. Reject landscapes, animals, buildings, clothing-only close-ups, and images whose main subject is printed text.",
    queries: [
      "male aesthetic",
      "masculine lifestyle aesthetic",
      "young man lifestyle aesthetic",
      "male portrait aesthetic",
      "candid male aesthetic photography",
    ],
  },
  {
    id: "slide-01-study",
    key: "study",
    slide: 1,
    label: "Studying",
    category: "studying",
    source: "pinterest",
    requiredSubject: "A person studying intensely at a desk.",
    queries: ["dark academia studying aesthetic", "student writing at desk photography", "focused studying desk lamp", "university student studying at night"],
  },
  {
    id: "slide-01-reading",
    key: "reading-collage",
    slide: 1,
    label: "Reading",
    category: "reading",
    source: "pinterest",
    requiredSubject: "A person reading books or academic material.",
    queries: ["man reading books aesthetic", "person reading books photography", "reading textbook at a desk", "student reading academic book"],
  },
  {
    id: "slide-01-papers",
    key: "papers",
    slide: 1,
    label: "Study materials",
    category: "academic-papers",
    source: "pinterest",
    requiredSubject: "A desk or room filled with notebooks, research papers, or study materials.",
    queries: [
      "messy academic research papers aesthetic",
      "messy study desk with papers",
      "dark academia research desk",
      "scattered notebooks and textbooks",
      "university student study materials aesthetic",
    ],
  },
  {
    id: "slide-02-investing",
    key: "investing",
    slide: 2,
    label: "Investing",
    category: "investing",
    source: "pinterest",
    requiredSubject: "Financial charts, trading screens, investment research, or an identifiable investing activity.",
    queries: ["investing aesthetic", "stock market trading laptop", "financial charts desk setup", "investor workstation photography", "stock trading aesthetic"],
  },
  {
    id: "slide-02-coding-ai",
    key: "coding",
    slide: 2,
    label: "Coding/AI",
    category: "coding-ai",
    source: "pinterest",
    requiredSubject: "Programming code, a development environment, a coding workspace, or AI development tools.",
    queries: ["coding programming setup aesthetic", "programming setup aesthetic", "AI developer desk setup", "software engineering aesthetic"],
  },
  {
    id: "slide-02-content-creation",
    key: "content",
    slide: 2,
    label: "Content creation",
    category: "content-creation",
    source: "pinterest",
    requiredSubject: "Cameras, filming equipment, content production, or a creator actively producing content.",
    queries: ["content creator camera setup aesthetic", "content creator setup aesthetic", "camera laptop content creation", "filming content aesthetic"],
  },
  {
    id: "slide-02-selling",
    key: "selling",
    slide: 2,
    label: "Selling",
    category: "selling",
    source: "pinterest",
    requiredSubject: "Product packaging, customer orders, shipping parcels, or an identifiable selling activity.",
    queries: ["ecommerce packaging orders aesthetic", "small business shipping orders", "entrepreneur packing products", "online seller packing orders"],
  },
  {
    id: "slide-03-designing",
    key: "designing",
    slide: 3,
    label: "Designing",
    category: "designing",
    source: "pinterest",
    requiredSubject: "Graphic design software, design sketches, visual design work, or an identifiable design activity.",
    queries: ["graphic designing workspace aesthetic", "UI UX designer workspace", "designing on laptop aesthetic", "creative design desk setup"],
  },
  {
    id: "slide-03-editing",
    key: "editing",
    slide: 3,
    label: "Editing",
    category: "editing",
    source: "pinterest",
    requiredSubject: "Video editing software, an editing timeline, or a person editing video.",
    queries: ["video editing setup aesthetic", "video editing desk setup", "davinci resolve editing aesthetic", "premiere pro editing workspace"],
  },
  {
    id: "slide-03-brain-games",
    key: "chess",
    slide: 3,
    label: "Brain games",
    category: "brain-games",
    source: "pinterest",
    requiredSubject: "Chess, puzzles, or another recognizable intellectual game.",
    queries: ["chess board aesthetic", "chess board dark academia", "intellectual games aesthetic", "solving puzzles aesthetic"],
  },
  {
    id: "slide-03-random-skills",
    key: "craft",
    slide: 3,
    label: "Random skills",
    category: "random-skills",
    source: "pinterest",
    requiredSubject: "A person practicing or learning an identifiable practical or creative skill.",
    queries: ["woodworking craftsmanship aesthetic", "woodworking aesthetic", "craftsmanship workshop photography", "hands crafting wood furniture"],
  },
  {
    id: "slide-04-journaling",
    key: "journaling",
    slide: 4,
    label: "Journaling",
    category: "journaling",
    source: "pinterest",
    requiredSubject: "A journal, handwritten entries, or someone actively journaling.",
    queries: ["journaling aesthetic", "handwritten journal aesthetic", "notebook journaling desk", "morning journaling aesthetic"],
  },
  {
    id: "slide-04-reading",
    key: "reading",
    slide: 4,
    label: "Reading",
    category: "reading",
    source: "pinterest",
    requiredSubject: "Books or someone actively reading.",
    queries: ["reading books aesthetic", "reading books dark academia", "book coffee aesthetic", "late night reading aesthetic"],
  },
  {
    id: "slide-04-studying",
    key: "studying",
    slide: 4,
    label: "Studying",
    category: "studying",
    source: "pinterest",
    requiredSubject: "Academic notes, textbooks, study materials, or an identifiable studying activity.",
    queries: ["university studying aesthetic", "library studying aesthetic", "university study desk", "productive student aesthetic"],
  },
  {
    id: "slide-04-languages",
    key: "languages",
    slide: 4,
    label: "Learning new languages",
    category: "language-learning",
    source: "pinterest",
    requiredSubject: "A language-learning app, vocabulary notes, a foreign-language textbook, or someone studying a language.",
    queries: ["language learning aesthetic", "learning languages notebook", "duolingo study aesthetic", "foreign language vocabulary notes"],
  },
  {
    id: "slide-05-sports",
    key: "sports",
    slide: 5,
    label: "Sports",
    category: "sports",
    source: "pinterest",
    requiredSubject: "Someone playing or training a sport, or recognizable sports equipment in a training setting.",
    queries: ["sports training aesthetic", "boxing training aesthetic", "athlete training aesthetic", "basketball training aesthetic"],
  },
  {
    id: "slide-05-gym",
    key: "gym",
    slide: 5,
    label: "Gym",
    category: "gym",
    source: "pinterest",
    requiredSubject: "Gym equipment, weights, strength training, or someone working out.",
    queries: ["dark gym aesthetic", "weightlifting aesthetic", "gym aesthetic", "workout gym photography"],
  },
  {
    id: "slide-05-running",
    key: "running",
    slide: 5,
    label: "Running",
    category: "running",
    source: "pinterest",
    requiredSubject: "Someone running, or running equipment shown as part of a run.",
    queries: ["running aesthetic", "morning running aesthetic", "runner training aesthetic", "running track photography"],
  },
  {
    id: "slide-05-hermit",
    key: "hermit",
    slide: 5,
    label: "Hermit app",
    category: "hermit",
    source: "hermit",
    requiredSubject: "An actual Hermit app screenshot or approved Hermit photograph from the local asset folder.",
    queries: [],
  },
]

const byKey = new Map(IMAGE_REGISTRY.map((spec) => [spec.key, spec]))
const byId = new Map(IMAGE_REGISTRY.map((spec) => [spec.id, spec]))

export function imageSpec(key: string) {
  const spec = byKey.get(key)
  if (!spec) throw new Error(`No image registry entry for ${key}.`)
  return spec
}

export function imageSpecById(id: string) {
  return byId.get(id) ?? null
}

export function queriesFor(key: string, limit: number) {
  return imageSpec(key).queries.slice(0, Math.max(1, limit))
}

const BROADER: Record<string, string[]> = {
  portrait: ["candid photo of a young man at home", "man sitting by a window lifestyle"],
  study: ["student studying with notebooks", "person doing homework at a desk"],
  "reading-collage": ["someone reading a book indoors", "open book in someone's hands"],
  papers: ["textbooks and notebooks on a desk", "study notes spread across a table"],
  investing: ["stock chart on a laptop screen", "person researching investments at a desk"],
  coding: ["computer screen filled with programming code", "software developer working at a computer"],
  content: ["creator filming with a camera and laptop", "video camera next to a laptop"],
  selling: ["stack of shipping packages on a table", "person packing products for customers"],
  designing: ["design software open on a laptop", "sketches and a laptop on a design desk"],
  editing: ["video editing timeline on a monitor", "person editing a video on a computer"],
  chess: ["chess pieces on a board", "person playing chess"],
  craft: ["person learning woodworking", "hands practicing a craft in a workshop"],
  journaling: ["open handwritten journal on a desk", "person writing in a notebook"],
  reading: ["person reading a book", "open book on a table"],
  studying: ["student with textbooks and notes", "studying at a library desk"],
  languages: ["foreign language vocabulary notebook", "language lesson notes on a desk"],
  sports: ["athlete training with sports equipment", "person practicing a sport"],
  gym: ["weights in a gym", "person lifting weights"],
  running: ["person running outdoors", "runner on a track"],
}

export function broaderQueries(key: string) {
  return BROADER[key] ?? []
}

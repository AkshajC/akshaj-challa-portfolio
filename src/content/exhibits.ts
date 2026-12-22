// Every fact on the site lives here. Sources: Akshaj's resume and his own notes.
export interface Exhibit {
  slug: string;
  name: string;
  /** One line under the alcove. */
  line: string;
  role: string;
  dates: string;
  summary: string;
  points: string[];
  links: { label: string; href: string }[];
}

export const exhibits: Exhibit[] = [
  {
    slug: 'scanner',
    name: 'Options flow scanner',
    line: 'Finds the odd trade in 120,000 a day',
    role: 'Lead AI/Software Engineering Intern, ThinkSabio',
    dates: 'June 2025 to Oct. 2026',
    summary: 'I pitched an options alert system to the CEO and CTO, then led 19 interns to build it. It shipped to about 900 subscribers.',
    points: [
      'Flags likely institutional trades in 120,000 options contracts a day, using an isolation forest and k‑means.',
      'About 90% accurate on 1,500 labeled trades, 27 points above a simple volume rule. In testing, precision 0.96 and recall 0.87.',
      'I designed the Python backend that takes in data, scores it and sends alerts, with retries when a source fails.',
    ],
    links: [{ label: 'My open-source rebuild: options data API', href: 'https://github.com/AkshajC/options-data-api' }],
  },
  {
    slug: 'haggler',
    name: 'Haggler',
    line: 'An AI agent that negotiates for you',
    role: 'Hackathon project, 3rd of 64 teams',
    dates: 'May 2026',
    summary: 'You say what you want to buy. An AI agent finds listings and negotiates the price with sellers.',
    points: [
      'Built and shipped as a full-stack app in one weekend.',
      'FastAPI backend and Next.js frontend in one repository.',
      "Replaced fragile scraping that took over 18 minutes a run with eBay's Browse API.",
    ],
    links: [],
  },
  {
    slug: 'vex',
    name: 'Ranger 2.0',
    line: 'Our VEX High Stakes robot, 2024–25',
    role: 'Co-Captain and Instructor, Teams 3134R and 2570R',
    dates: 'Co-Captain since Feb. 2021 · Instructor since 2023',
    summary: "Ranger 2.0 is Team 3134R's robot for VEX High Stakes, the 2024–25 season. I lead the C++ code that drives our robots on their own, and teach it to younger students.",
    points: [
      'Autonomous control with PID, pure pursuit and odometry.',
      'Taught C++ and sensors to 60 students since 2023.',
      'Earlier seasons: Division Runner-Up at Worlds in 2022 and 2024.',
    ],
    links: [],
  },
  {
    slug: 'formula-slug',
    name: 'Formula Slug',
    line: 'Speed control for an autonomous race car',
    role: 'Software, Autonomous Team, UC Santa Cruz',
    dates: '2026 to present',
    summary: "I work on speed control on the autonomous subteam of software at Formula Slug, UC Santa Cruz's Formula SAE team.",
    points: [
      'Tuned a PID speed controller automatically over 5,040 simulated runs.',
      'Anti-windup cut overshoot from 46.6 to 0.04 m/s in simulation.',
      'Trained a PyTorch model that recovers the controller gains on speeds it had not seen.',
    ],
    links: [{ label: 'See the autotuner', href: 'https://github.com/AkshajC/fs-5-software-intro-projects' }],
  },
  {
    slug: 'ai-research',
    name: 'AI research',
    line: 'Medical text, and images that fool models',
    role: 'AI Research Intern, WeKare AI and Inspirit AI',
    dates: 'Jan. 2025 to Sep. 2025',
    summary: 'Two internships: one on understanding symptom descriptions, one on how easily image models are fooled.',
    points: [
      'WeKare AI: built a Llama 4 pipeline that turns 4,300 written symptom descriptions into records a classifier can use.',
      'WeKare AI: compared 5 retrieval models. ClinicalBERT was best, at 89% retrieval accuracy.',
      'Inspirit AI: fine-tuned an image model on CIFAR-10 to 94.9% test accuracy.',
      'Inspirit AI: showed that small, targeted noise cut a baseline model from 54.2% to 12.1% accuracy.',
    ],
    links: [],
  },
  {
    slug: 'usaco',
    name: 'USACO Platinum',
    line: 'Competitive programming',
    role: 'USA Computing Olympiad',
    dates: '2023 to 2026',
    summary: 'I reached Platinum, the top division of the USA Computing Olympiad.',
    points: [],
    links: [],
  },
];

export const bySlug = (slug: string | null) => exhibits.findIndex((e) => e.slug === slug);

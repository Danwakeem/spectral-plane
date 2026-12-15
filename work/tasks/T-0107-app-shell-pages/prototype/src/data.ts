import garden from "./assets/previews/garden.png"
import skate from "./assets/previews/skate.png"
import recipe from "./assets/previews/recipe.png"
import dash from "./assets/previews/dash.png"
import trip from "./assets/previews/trip.png"
import memo from "./assets/previews/memo.png"

export type Page = { id: string; title: string; version: number; when: string; comments: number; img: string | null; archived: boolean; url: string }

export const PAGES: Page[] = [
  { id: "1", title: "Back garden plan 2027", version: 4, when: "2 hours ago", comments: 2, img: garden, archived: false, url: "#" },
  { id: "2", title: "Southside Open: street final results", version: 1, when: "Yesterday", comments: 0, img: skate, archived: false, url: "#" },
  { id: "3", title: "Sunday lemon ricotta pancakes", version: 2, when: "3 days ago", comments: 0, img: recipe, archived: false, url: "#" },
  { id: "4", title: "Weekly metrics", version: 11, when: "Dec 9", comments: 1, img: dash, archived: false, url: "#" },
  { id: "5", title: "Lisbon in four days", version: 3, when: "Dec 2", comments: 0, img: trip, archived: false, url: "#" },
  { id: "6", title: "Memo: moving standup to async", version: 1, when: "Just now", comments: 0, img: null, archived: false, url: "#" },
  { id: "7", title: "Old memo: office move", version: 2, when: "Oct 14", comments: 0, img: memo, archived: true, url: "#" },
  { id: "8", title: "Weekly metrics (draft)", version: 5, when: "Sep 30", comments: 0, img: dash, archived: true, url: "#" },
]

export type Key = { id: string; name: string; created: string; used: string; tail: string }
export const KEYS: Key[] = [
  { id: "k1", name: "Laptop, Claude Code", created: "Nov 3", used: "2 hours ago", tail: "9f2c" },
  { id: "k2", name: "Home server cron", created: "Nov 21", used: "Dec 1", tail: "41ab" },
  { id: "k3", name: "Old phone", created: "Oct 8", used: "Never", tail: "07de" },
]
export const AGENTS = [
  { id: "a1", name: "Claude", allowed: "Nov 3", used: "2 hours ago" },
  { id: "a2", name: "ChatGPT", allowed: "Dec 4", used: "Dec 6" },
]

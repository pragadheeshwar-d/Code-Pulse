export interface Quote {
  id: number;
  text: string;
  author: string;
  highlight?: string;
  category: 'programming' | 'competitive_programming' | 'consistency' | 'discipline' | 'learning' | 'growth';
}

export const quotes: Quote[] = [
  {
    id: 1,
    text: "Small steps every day lead to big achievements.",
    author: "Anonymous",
    highlight: "big achievements.",
    category: "consistency"
  },
  {
    id: 2,
    text: "First, solve the problem. Then, write the code.",
    author: "John Johnson",
    highlight: "solve the problem.",
    category: "programming"
  },
  {
    id: 3,
    text: "Premature optimization is the root of all evil in programming.",
    author: "Donald Knuth",
    highlight: "Premature optimization",
    category: "programming"
  },
  {
    id: 4,
    text: "Simplicity is prerequisite for reliability.",
    author: "Edsger W. Dijkstra",
    highlight: "Simplicity",
    category: "discipline"
  },
  {
    id: 5,
    text: "Talk is cheap. Show me the code.",
    author: "Linus Torvalds",
    highlight: "Show me the code.",
    category: "programming"
  },
  {
    id: 6,
    text: "Discipline is choosing between what you want now and what you want most.",
    author: "Abraham Lincoln",
    highlight: "what you want most.",
    category: "discipline"
  },
  {
    id: 7,
    text: "An algorithm must be seen to be believed.",
    author: "Donald Knuth",
    highlight: "seen to be believed.",
    category: "competitive_programming"
  },
  {
    id: 8,
    text: "Continuous effort, not strength or intelligence, is the key to unlocking our potential.",
    author: "Winston Churchill",
    highlight: "Continuous effort",
    category: "consistency"
  },
  {
    id: 9,
    text: "Programs must be written for people to read, and only incidentally for machines to execute.",
    author: "Harold Abelson",
    highlight: "for people to read",
    category: "programming"
  },
  {
    id: 10,
    text: "Every great developer got there by solving problems they were unqualified to solve until they actually did it.",
    author: "Patrick McKenzie",
    highlight: "solving problems",
    category: "growth"
  },
  {
    id: 11,
    text: "The master has failed more times than the beginner has even tried.",
    author: "Stephen McCranie",
    highlight: "failed more times",
    category: "learning"
  },
  {
    id: 12,
    text: "Consistency is what transforms average into excellence.",
    author: "Anonymous",
    highlight: "transforms average into excellence.",
    category: "consistency"
  },
  {
    id: 13,
    text: "Clean code always looks like it was written by someone who cares.",
    author: "Robert C. Martin",
    highlight: "someone who cares.",
    category: "discipline"
  },
  {
    id: 14,
    text: "Success is the sum of small efforts repeated day in and day out.",
    author: "Robert Collier",
    highlight: "repeated day in and day out.",
    category: "consistency"
  },
  {
    id: 15,
    text: "A complex system that works is invariably found to have evolved from a simple system that worked.",
    author: "John Gall",
    highlight: "evolved from a simple system",
    category: "programming"
  },
  {
    id: 16,
    text: "The secret to getting ahead is getting started.",
    author: "Mark Twain",
    highlight: "getting started.",
    category: "growth"
  },
  {
    id: 17,
    text: "One AC submission today is worth a hundred intentions tomorrow.",
    author: "Competitive Programmer Proverb",
    highlight: "One AC submission today",
    category: "competitive_programming"
  },
  {
    id: 18,
    text: "Focus on the process, not just the rating. The rating is a lagging indicator of skill.",
    author: "Anonymous",
    highlight: "lagging indicator of skill.",
    category: "competitive_programming"
  },
  {
    id: 19,
    text: "The only way to learn a new programming language is by writing programs in it.",
    author: "Dennis Ritchie",
    highlight: "by writing programs in it.",
    category: "learning"
  },
  {
    id: 20,
    text: "It's not that I'm so smart, it's just that I stay with problems longer.",
    author: "Albert Einstein",
    highlight: "stay with problems longer.",
    category: "discipline"
  },
  {
    id: 21,
    text: "Make it work, make it right, make it fast.",
    author: "Kent Beck",
    highlight: "Make it work, make it right, make it fast.",
    category: "programming"
  },
  {
    id: 22,
    text: "Debugging is twice as hard as writing the code in the first place.",
    author: "Brian Kernighan",
    highlight: "Debugging is twice as hard",
    category: "programming"
  },
  {
    id: 23,
    text: "You don't have to be great to start, but you have to start to be great.",
    author: "Zig Ziglar",
    highlight: "have to start to be great.",
    category: "growth"
  },
  {
    id: 24,
    text: "Mastery comes from deliberate practice on edge cases.",
    author: "Anonymous",
    highlight: "deliberate practice",
    category: "competitive_programming"
  },
  {
    id: 25,
    text: "Do what you can, with what you have, where you are.",
    author: "Theodore Roosevelt",
    highlight: "Do what you can",
    category: "consistency"
  },
  {
    id: 26,
    text: "The best error message is the one that never shows up.",
    author: "Thomas Fuchs",
    highlight: "never shows up.",
    category: "programming"
  },
  {
    id: 27,
    text: "Action is the foundational key to all success.",
    author: "Pablo Picasso",
    highlight: "foundational key",
    category: "discipline"
  },
  {
    id: 28,
    text: "Understanding an algorithm requires analyzing both its time and space bounds.",
    author: "Robert Sedgewick",
    highlight: "time and space bounds.",
    category: "competitive_programming"
  },
  {
    id: 29,
    text: "The only limit to our realization of tomorrow will be our doubts of today.",
    author: "Franklin D. Roosevelt",
    highlight: "realization of tomorrow",
    category: "growth"
  },
  {
    id: 30,
    text: "Good code is its own best documentation.",
    author: "Steve McConnell",
    highlight: "own best documentation.",
    category: "discipline"
  },
  {
    id: 31,
    text: "Don't count the days, make the days count.",
    author: "Muhammad Ali",
    highlight: "make the days count.",
    category: "consistency"
  },
  {
    id: 32,
    text: "Think twice, code once.",
    author: "Software Engineering Adage",
    highlight: "Think twice, code once.",
    category: "discipline"
  },
  {
    id: 33,
    text: "Great code is born from deep concentration and quiet persistence.",
    author: "Anonymous",
    highlight: "quiet persistence.",
    category: "growth"
  },
  {
    id: 34,
    text: "In competitive programming, intuition is just compressed experience.",
    author: "Gennady Korotkevich",
    highlight: "compressed experience.",
    category: "competitive_programming"
  },
  {
    id: 35,
    text: "Code never lies, comments sometimes do.",
    author: "Ron Jeffries",
    highlight: "Code never lies",
    category: "programming"
  },
  {
    id: 36,
    text: "Motivation gets you going, but discipline keeps you growing.",
    author: "John C. Maxwell",
    highlight: "discipline keeps you growing.",
    category: "discipline"
  },
  {
    id: 37,
    text: "Small daily improvements over time lead to stunning results.",
    author: "Robin Sharma",
    highlight: "stunning results.",
    category: "consistency"
  },
  {
    id: 38,
    text: "Any fool can write code that a computer can understand. Good programmers write code that humans can understand.",
    author: "Martin Fowler",
    highlight: "that humans can understand.",
    category: "programming"
  },
  {
    id: 39,
    text: "Every problem you solve today makes tomorrow's contest easier.",
    author: "Anonymous",
    highlight: "Every problem you solve",
    category: "competitive_programming"
  },
  {
    id: 40,
    text: "Experience is the name everyone gives to their mistakes.",
    author: "Oscar Wilde",
    highlight: "name everyone gives to their mistakes.",
    category: "learning"
  },
  {
    id: 41,
    text: "We are what we repeatedly do. Excellence, then, is not an act, but a habit.",
    author: "Will Durant",
    highlight: "not an act, but a habit.",
    category: "consistency"
  },
  {
    id: 42,
    text: "Simplicity is the soul of efficiency.",
    author: "Austin Freeman",
    highlight: "soul of efficiency.",
    category: "programming"
  },
  {
    id: 43,
    text: "The hard days are the days when champions are built.",
    author: "Anonymous",
    highlight: "champions are built.",
    category: "growth"
  },
  {
    id: 44,
    text: "When facing a difficult problem, break it into smaller invariants.",
    author: "Edsger W. Dijkstra",
    highlight: "break it into smaller invariants.",
    category: "competitive_programming"
  },
  {
    id: 45,
    text: "Don't wish it were easier, wish you were better.",
    author: "Jim Rohn",
    highlight: "wish you were better.",
    category: "discipline"
  },
  {
    id: 46,
    text: "Software is a great combination between artistry and engineering.",
    author: "Bill Gates",
    highlight: "artistry and engineering.",
    category: "programming"
  },
  {
    id: 47,
    text: "A streak isn't just a number; it's a testament to your daily commitment.",
    author: "CodePulse",
    highlight: "daily commitment.",
    category: "consistency"
  },
  {
    id: 48,
    text: "Failure is not the opposite of success; it's part of success.",
    author: "Arianna Huffington",
    highlight: "part of success.",
    category: "learning"
  },
  {
    id: 49,
    text: "Before software can be reusable, it first has to be usable.",
    author: "Ralph Johnson",
    highlight: "first has to be usable.",
    category: "programming"
  },
  {
    id: 50,
    text: "If you can't solve the problem simply, you don't understand it deeply enough.",
    author: "Anonymous",
    highlight: "understand it deeply enough.",
    category: "competitive_programming"
  },
  {
    id: 51,
    text: "Energy and persistence conquer all things.",
    author: "Benjamin Franklin",
    highlight: "conquer all things.",
    category: "discipline"
  },
  {
    id: 52,
    text: "Perfection is achieved not when there is nothing more to add, but when there is nothing left to take away.",
    author: "Antoine de Saint-Exupéry",
    highlight: "nothing left to take away.",
    category: "discipline"
  },
  {
    id: 53,
    text: "The only bad workout is the one that didn't happen. The same applies to coding.",
    author: "Anonymous",
    highlight: "The same applies to coding.",
    category: "consistency"
  },
  {
    id: 54,
    text: "Always code as if the guy who ends up maintaining your code will be a violent psychopath who knows where you live.",
    author: "John Woods",
    highlight: "maintaining your code",
    category: "programming"
  },
  {
    id: 55,
    text: "Speed comes from accuracy. Never optimize what you haven't yet proven correct.",
    author: "Anonymous",
    highlight: "Speed comes from accuracy.",
    category: "competitive_programming"
  },
  {
    id: 56,
    text: "An investment in knowledge pays the best interest.",
    author: "Benjamin Franklin",
    highlight: "pays the best interest.",
    category: "learning"
  },
  {
    id: 57,
    text: "Fall in love with the problem, not the first solution that comes to mind.",
    author: "Anonymous",
    highlight: "Fall in love with the problem",
    category: "growth"
  },
  {
    id: 58,
    text: "The best way to predict the future is to invent it.",
    author: "Alan Kay",
    highlight: "invent it.",
    category: "programming"
  },
  {
    id: 59,
    text: "Show up even when inspiration does not. Consistency beats motivation every time.",
    author: "Anonymous",
    highlight: "Consistency beats motivation",
    category: "consistency"
  },
  {
    id: 60,
    text: "Computer science is no more about computers than astronomy is about telescopes.",
    author: "Edsger W. Dijkstra",
    highlight: "Computer science",
    category: "learning"
  },
  {
    id: 61,
    text: "Patience and persistence will turn any runtime error into a green verdict.",
    author: "Competitive Programmer Wisdom",
    highlight: "green verdict.",
    category: "competitive_programming"
  },
  {
    id: 62,
    text: "Do one thing every day that challenges your mental endurance.",
    author: "Anonymous",
    highlight: "challenges your mental endurance.",
    category: "discipline"
  },
  {
    id: 63,
    text: "You can't build a great building on a weak foundation.",
    author: "Gordon B. Hinckley",
    highlight: "great building on a weak foundation.",
    category: "learning"
  },
  {
    id: 64,
    text: "Code with purpose, debug with patience, learn with humility.",
    author: "CodePulse",
    highlight: "Code with purpose",
    category: "growth"
  },
  {
    id: 65,
    text: "Controlling complexity is the essence of computer programming.",
    author: "Brian Kernighan",
    highlight: "Controlling complexity",
    category: "programming"
  },
  {
    id: 66,
    text: "Every grandmaster was once a beginner who refused to surrender.",
    author: "Anonymous",
    highlight: "refused to surrender.",
    category: "competitive_programming"
  },
  {
    id: 67,
    text: "Habits are the compound interest of self-improvement.",
    author: "James Clear",
    highlight: "compound interest of self-improvement.",
    category: "consistency"
  },
  {
    id: 68,
    text: "Testing can only prove the presence of bugs, not their absence.",
    author: "Edsger W. Dijkstra",
    highlight: "presence of bugs",
    category: "programming"
  },
  {
    id: 69,
    text: "The pain of discipline is far less than the pain of regret.",
    author: "Jim Rohn",
    highlight: "pain of discipline",
    category: "discipline"
  },
  {
    id: 70,
    text: "A well-defined data structure solves half the algorithmic difficulty.",
    author: "Niklaus Wirth",
    highlight: "well-defined data structure",
    category: "competitive_programming"
  },
  {
    id: 71,
    text: "There are no shortcuts to any place worth going.",
    author: "Beverly Sills",
    highlight: "no shortcuts",
    category: "growth"
  },
  {
    id: 72,
    text: "First understand the constraints; the optimal complexity will reveal itself.",
    author: "Anonymous",
    highlight: "understand the constraints",
    category: "competitive_programming"
  },
  {
    id: 73,
    text: "Real programmers count from zero and never stop learning.",
    author: "Anonymous",
    highlight: "never stop learning.",
    category: "learning"
  },
  {
    id: 74,
    text: "The man who moves a mountain begins by carrying away small stones.",
    author: "Confucius",
    highlight: "carrying away small stones.",
    category: "consistency"
  },
  {
    id: 75,
    text: "Good judgment comes from experience, and experience comes from bad judgment.",
    author: "Rita Mae Brown",
    highlight: "experience comes from bad judgment.",
    category: "learning"
  },
  {
    id: 76,
    text: "Refactor often. Beautiful code is cultivated, not written in a single rush.",
    author: "Martin Fowler",
    highlight: "Beautiful code is cultivated",
    category: "programming"
  },
  {
    id: 77,
    text: "Your mind is for having ideas, not holding them. Sketch your logic on paper first.",
    author: "David Allen",
    highlight: "Sketch your logic on paper",
    category: "discipline"
  },
  {
    id: 78,
    text: "A Wrong Answer verdict is just an unhandled edge case waiting to be uncovered.",
    author: "Competitive Programming Adage",
    highlight: "unhandled edge case",
    category: "competitive_programming"
  },
  {
    id: 79,
    text: "Don't let what you cannot do interfere with what you can do.",
    author: "John Wooden",
    highlight: "what you can do.",
    category: "growth"
  },
  {
    id: 80,
    text: "Code is like humor. When you have to explain it, it’s bad.",
    author: "Cory House",
    highlight: "Code is like humor.",
    category: "programming"
  },
  {
    id: 81,
    text: "Daily practice compounds into extraordinary intuition.",
    author: "Anonymous",
    highlight: "Daily practice compounds",
    category: "consistency"
  },
  {
    id: 82,
    text: "The function of good software is to make the complex appear simple.",
    author: "Grady Booch",
    highlight: "make the complex appear simple.",
    category: "programming"
  },
  {
    id: 83,
    text: "Hard work beats talent when talent fails to work hard.",
    author: "Tim Notke",
    highlight: "Hard work beats talent",
    category: "discipline"
  },
  {
    id: 84,
    text: "Binary search teaches us that even in chaos, structured thinking halves the search space.",
    author: "CodePulse",
    highlight: "structured thinking",
    category: "competitive_programming"
  },
  {
    id: 85,
    text: "Never stop being a student. The moment you think you know it all, you stop growing.",
    author: "Anonymous",
    highlight: "Never stop being a student.",
    category: "learning"
  },
  {
    id: 86,
    text: "A programmer is a person who clarifies what a human wants until it can be understood by a machine.",
    author: "Anonymous",
    highlight: "clarifies what a human wants",
    category: "programming"
  },
  {
    id: 87,
    text: "Focus is a superpower in an age of infinite distractions.",
    author: "Anonymous",
    highlight: "Focus is a superpower",
    category: "discipline"
  },
  {
    id: 88,
    text: "A day without code is a missed opportunity to become 1% sharper.",
    author: "CodePulse",
    highlight: "1% sharper.",
    category: "consistency"
  },
  {
    id: 89,
    text: "Dynamic programming is just remembering answers to subproblems you already solved.",
    author: "Richard Bellman",
    highlight: "remembering answers",
    category: "competitive_programming"
  },
  {
    id: 90,
    text: "The expert in anything was once a beginner.",
    author: "Helen Hayes",
    highlight: "once a beginner.",
    category: "growth"
  },
  {
    id: 91,
    text: "Writing code is like writing prose: the first draft is never the final masterpiece.",
    author: "Anonymous",
    highlight: "first draft is never the final masterpiece.",
    category: "programming"
  },
  {
    id: 92,
    text: "Small daily milestones protect you from burnout while delivering exponential growth.",
    author: "Anonymous",
    highlight: "exponential growth.",
    category: "consistency"
  },
  {
    id: 93,
    text: "Climbing to the top requires agility, endurance, and knowing when to backtrack.",
    author: "CodePulse",
    highlight: "Climbing to the top",
    category: "competitive_programming"
  },
  {
    id: 94,
    text: "It always seems impossible until it's done.",
    author: "Nelson Mandela",
    highlight: "impossible until it's done.",
    category: "growth"
  },
  {
    id: 95,
    text: "The greatest teacher, failure is.",
    author: "Yoda",
    highlight: "greatest teacher, failure is.",
    category: "learning"
  },
  {
    id: 96,
    text: "Precision in thought produces clarity in code.",
    author: "Anonymous",
    highlight: "clarity in code.",
    category: "discipline"
  },
  {
    id: 97,
    text: "Don't measure progress by ease; measure it by the difficulty of problems you now conquer.",
    author: "CodePulse",
    highlight: "measure it by the difficulty",
    category: "competitive_programming"
  },
  {
    id: 98,
    text: "Perseverance is failing nineteen times and succeeding the twentieth.",
    author: "Julie Andrews",
    highlight: "succeeding the twentieth.",
    category: "growth"
  },
  {
    id: 99,
    text: "The goal is not to write code faster; it's to think faster so less code is needed.",
    author: "Anonymous",
    highlight: "think faster so less code is needed.",
    category: "programming"
  },
  {
    id: 100,
    text: "True mastery is when the difficult appears effortless.",
    author: "Anonymous",
    highlight: "True mastery",
    category: "discipline"
  },
  {
    id: 101,
    text: "Every key you press today shapes the engineer you will be tomorrow.",
    author: "CodePulse",
    highlight: "shapes the engineer you will be",
    category: "consistency"
  },
  {
    id: 102,
    text: "Graph theory teaches us that every disconnected component can be linked with the right bridge.",
    author: "Competitive Programmer Wisdom",
    highlight: "linked with the right bridge.",
    category: "competitive_programming"
  },
  {
    id: 103,
    text: "Stay curious, stay humble, keep shipping.",
    author: "Anonymous",
    highlight: "keep shipping.",
    category: "growth"
  },
  {
    id: 104,
    text: "The difference between ordinary and extraordinary is that little extra.",
    author: "Jimmy Johnson",
    highlight: "that little extra.",
    category: "discipline"
  },
  {
    id: 105,
    text: "A clean commit history begins with a focused mind.",
    author: "CodePulse",
    highlight: "focused mind.",
    category: "programming"
  }
];

/**
 * Calculates a stable, deterministic calendar day index using local date components.
 * Guarantees that:
 * 1. The same calendar date always produces the exact same quote.
 * 2. Crossing midnight advances deterministically to the next quote.
 * 3. Page refreshes during the day remain 100% consistent with zero random jitter.
 */
export function getDayIndex(date: Date = new Date()): number {
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();
  // Use UTC representation of local date components to avoid DST anomalies
  const localMidnight = Date.UTC(year, month, day);
  const epochMidnight = Date.UTC(2026, 0, 1);
  return Math.floor((localMidnight - epochMidnight) / (24 * 60 * 60 * 1000));
}

/**
 * Selects one quote deterministically based on the provided date.
 */
export function getDailyQuote(date: Date = new Date()): Quote {
  const dayIndex = getDayIndex(date);
  const index = ((dayIndex % quotes.length) + quotes.length) % quotes.length;
  return quotes[index];
}

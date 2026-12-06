export interface CuratedProblemEntry {
  platform: 'leetcode' | 'codeforces' | 'atcoder' | 'codechef' | 'geeksforgeeks' | 'hackerrank';
  slug: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  topic: string;
  pattern_slug: string;
  section_name: string;
  step_number: number;
}

export function entryToUrl(platform: CuratedProblemEntry['platform'], slug: string): string {
  switch (platform) {
    case 'leetcode':
      return `https://leetcode.com/problems/${slug}/`;
    case 'codeforces':
      return `https://codeforces.com/problemset/problem/${slug}`;
    case 'atcoder':
      return `https://atcoder.jp/contests/${slug.split('/')[0]}/tasks/${slug.split('/')[1]}`;
    case 'codechef':
      return `https://www.codechef.com/problems/${slug}`;
    case 'geeksforgeeks':
      return `https://www.geeksforgeeks.org/problems/${slug}/1`;
    case 'hackerrank':
      return `https://www.hackerrank.com/challenges/${slug}/problem`;
  }
}

export function entryCanonicalKey(platform: CuratedProblemEntry['platform'], slug: string): string {
  if (platform === 'codeforces') return `codeforces:${slug.replace('/', '')}`;
  if (platform === 'atcoder') return `atcoder:${slug.split('/')[1]}`;
  return `${platform}:${slug}`;
}

// Complete 75 Canonical Blind 75 Problems (exact LeetCode slugs)
export const BLIND_75_ENTRIES: CuratedProblemEntry[] = [
  // Arrays & Hashing (8)
  { platform: 'leetcode', slug: 'contains-duplicate', title: 'Contains Duplicate', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'arrays-hashing', section_name: 'Arrays & Hashing', step_number: 1 },
  { platform: 'leetcode', slug: 'valid-anagram', title: 'Valid Anagram', difficulty: 'Easy', topic: 'Strings', pattern_slug: 'arrays-hashing', section_name: 'Arrays & Hashing', step_number: 1 },
  { platform: 'leetcode', slug: 'two-sum', title: 'Two Sum', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'arrays-hashing', section_name: 'Arrays & Hashing', step_number: 1 },
  { platform: 'leetcode', slug: 'group-anagrams', title: 'Group Anagrams', difficulty: 'Medium', topic: 'Hashing', pattern_slug: 'arrays-hashing', section_name: 'Arrays & Hashing', step_number: 1 },
  { platform: 'leetcode', slug: 'top-k-frequent-elements', title: 'Top K Frequent Elements', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'arrays-hashing', section_name: 'Arrays & Hashing', step_number: 1 },
  { platform: 'leetcode', slug: 'product-of-array-except-self', title: 'Product of Array Except Self', difficulty: 'Medium', topic: 'Arrays', pattern_slug: 'prefix-sum', section_name: 'Arrays & Hashing', step_number: 1 },
  { platform: 'leetcode', slug: 'encode-and-decode-strings', title: 'Encode and Decode Strings', difficulty: 'Medium', topic: 'Strings', pattern_slug: 'string-algorithms', section_name: 'Arrays & Hashing', step_number: 1 },
  { platform: 'leetcode', slug: 'longest-consecutive-sequence', title: 'Longest Consecutive Sequence', difficulty: 'Medium', topic: 'Hashing', pattern_slug: 'arrays-hashing', section_name: 'Arrays & Hashing', step_number: 1 },

  // Two Pointers (3)
  { platform: 'leetcode', slug: 'valid-palindrome', title: 'Valid Palindrome', difficulty: 'Easy', topic: 'Strings', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },
  { platform: 'leetcode', slug: '3sum', title: '3Sum', difficulty: 'Medium', topic: 'Two Pointers', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },
  { platform: 'leetcode', slug: 'container-with-most-water', title: 'Container With Most Water', difficulty: 'Medium', topic: 'Two Pointers', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },

  // Sliding Window (4)
  { platform: 'leetcode', slug: 'best-time-to-buy-and-sell-stock', title: 'Best Time to Buy and Sell Stock', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },
  { platform: 'leetcode', slug: 'longest-substring-without-repeating-characters', title: 'Longest Substring Without Repeating Characters', difficulty: 'Medium', topic: 'Sliding Window', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },
  { platform: 'leetcode', slug: 'longest-repeating-character-replacement', title: 'Longest Repeating Character Replacement', difficulty: 'Medium', topic: 'Sliding Window', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },
  { platform: 'leetcode', slug: 'minimum-window-substring', title: 'Minimum Window Substring', difficulty: 'Hard', topic: 'Sliding Window', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },

  // Stack (1)
  { platform: 'leetcode', slug: 'valid-parentheses', title: 'Valid Parentheses', difficulty: 'Easy', topic: 'Stack', pattern_slug: 'stack', section_name: 'Stack', step_number: 4 },

  // Binary Search (2)
  { platform: 'leetcode', slug: 'find-minimum-in-rotated-sorted-array', title: 'Find Minimum in Rotated Sorted Array', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 5 },
  { platform: 'leetcode', slug: 'search-in-rotated-sorted-array', title: 'Search in Rotated Sorted Array', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 5 },

  // Linked List (6)
  { platform: 'leetcode', slug: 'reverse-linked-list', title: 'Reverse Linked List', difficulty: 'Easy', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'merge-two-sorted-lists', title: 'Merge Two Sorted Lists', difficulty: 'Easy', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'reorder-list', title: 'Reorder List', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'remove-nth-node-from-end-of-list', title: 'Remove Nth Node From End of List', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'linked-list-cycle', title: 'Linked List Cycle', difficulty: 'Easy', topic: 'Linked Lists', pattern_slug: 'fast-slow-pointers', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'merge-k-sorted-lists', title: 'Merge k Sorted Lists', difficulty: 'Hard', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },

  // Trees (11)
  { platform: 'leetcode', slug: 'invert-binary-tree', title: 'Invert Binary Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'maximum-depth-of-binary-tree', title: 'Maximum Depth of Binary Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'same-tree', title: 'Same Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'subtree-of-another-tree', title: 'Subtree of Another Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'lowest-common-ancestor-of-a-binary-search-tree', title: 'Lowest Common Ancestor of a Binary Search Tree', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'binary-search-trees', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'binary-tree-level-order-traversal', title: 'Binary Tree Level Order Traversal', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-bfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'validate-binary-search-tree', title: 'Validate Binary Search Tree', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'binary-search-trees', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'kth-smallest-element-in-a-bst', title: 'Kth Smallest Element in a BST', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'binary-search-trees', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'construct-binary-tree-from-preorder-and-inorder-traversal', title: 'Construct Binary Tree from Preorder and Inorder Traversal', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'binary-tree-maximum-path-sum', title: 'Binary Tree Maximum Path Sum', difficulty: 'Hard', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'serialize-and-deserialize-binary-tree', title: 'Serialize and Deserialize Binary Tree', difficulty: 'Hard', topic: 'Trees', pattern_slug: 'tree-bfs', section_name: 'Trees', step_number: 7 },

  // Tries (3)
  { platform: 'leetcode', slug: 'implement-trie-prefix-tree', title: 'Implement Trie (Prefix Tree)', difficulty: 'Medium', topic: 'Trie', pattern_slug: 'trie', section_name: 'Tries', step_number: 8 },
  { platform: 'leetcode', slug: 'design-add-and-search-words-data-structure', title: 'Design Add and Search Words Data Structure', difficulty: 'Medium', topic: 'Trie', pattern_slug: 'trie', section_name: 'Tries', step_number: 8 },
  { platform: 'leetcode', slug: 'word-search-ii', title: 'Word Search II', difficulty: 'Hard', topic: 'Trie', pattern_slug: 'trie', section_name: 'Tries', step_number: 8 },

  // Heap / Priority Queue (1)
  { platform: 'leetcode', slug: 'find-median-from-data-stream', title: 'Find Median from Data Stream', difficulty: 'Hard', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 9 },

  // Backtracking (2)
  { platform: 'leetcode', slug: 'combination-sum', title: 'Combination Sum', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },
  { platform: 'leetcode', slug: 'word-search', title: 'Word Search', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },

  // Graphs (6)
  { platform: 'leetcode', slug: 'number-of-islands', title: 'Number of Islands', difficulty: 'Medium', topic: 'Matrix', pattern_slug: 'matrix-traversal', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'clone-graph', title: 'Clone Graph', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-dfs', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'pacific-atlantic-water-flow', title: 'Pacific Atlantic Water Flow', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-dfs', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'course-schedule', title: 'Course Schedule', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'topological-sorting', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'number-of-connected-components-in-an-undirected-graph', title: 'Number of Connected Components in an Undirected Graph', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'union-find', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'graph-valid-tree', title: 'Graph Valid Tree', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'union-find', section_name: 'Graphs', step_number: 11 },

  // Advanced Graphs (1)
  { platform: 'leetcode', slug: 'alien-dictionary', title: 'Alien Dictionary', difficulty: 'Hard', topic: 'Graphs', pattern_slug: 'topological-sorting', section_name: 'Advanced Graphs', step_number: 12 },

  // 1-D Dynamic Programming (10)
  { platform: 'leetcode', slug: 'climbing-stairs', title: 'Climbing Stairs', difficulty: 'Easy', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'house-robber', title: 'House Robber', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'house-robber-ii', title: 'House Robber II', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'longest-palindromic-substring', title: 'Longest Palindromic Substring', difficulty: 'Medium', topic: 'Strings', pattern_slug: 'string-algorithms', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'palindromic-substrings', title: 'Palindromic Substrings', difficulty: 'Medium', topic: 'Strings', pattern_slug: 'string-algorithms', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'decode-ways', title: 'Decode Ways', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: 'dynamic-programming', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'coin-change', title: 'Coin Change', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: 'knapsack', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'maximum-product-subarray', title: 'Maximum Product Subarray', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'word-break', title: 'Word Break', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: 'dynamic-programming', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'longest-increasing-subsequence', title: 'Longest Increasing Subsequence', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: '1-D Dynamic Programming', step_number: 13 },

  // 2-D Dynamic Programming (2)
  { platform: 'leetcode', slug: 'unique-paths', title: 'Unique Paths', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'longest-common-subsequence', title: 'Longest Common Subsequence', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },

  // Greedy (2)
  { platform: 'leetcode', slug: 'maximum-subarray', title: 'Maximum Subarray', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Greedy', step_number: 15 },
  { platform: 'leetcode', slug: 'jump-game', title: 'Jump Game', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Greedy', step_number: 15 },

  // Intervals (5)
  { platform: 'leetcode', slug: 'insert-interval', title: 'Insert Interval', difficulty: 'Medium', topic: 'Intervals', pattern_slug: 'intervals', section_name: 'Intervals', step_number: 16 },
  { platform: 'leetcode', slug: 'merge-intervals', title: 'Merge Intervals', difficulty: 'Medium', topic: 'Intervals', pattern_slug: 'intervals', section_name: 'Intervals', step_number: 16 },
  { platform: 'leetcode', slug: 'non-overlapping-intervals', title: 'Non-overlapping Intervals', difficulty: 'Medium', topic: 'Intervals', pattern_slug: 'intervals', section_name: 'Intervals', step_number: 16 },
  { platform: 'leetcode', slug: 'meeting-rooms', title: 'Meeting Rooms', difficulty: 'Easy', topic: 'Intervals', pattern_slug: 'intervals', section_name: 'Intervals', step_number: 16 },
  { platform: 'leetcode', slug: 'meeting-rooms-ii', title: 'Meeting Rooms II', difficulty: 'Medium', topic: 'Intervals', pattern_slug: 'intervals', section_name: 'Intervals', step_number: 16 },

  // Math & Geometry (3)
  { platform: 'leetcode', slug: 'rotate-image', title: 'Rotate Image', difficulty: 'Medium', topic: 'Matrix', pattern_slug: 'matrix-traversal', section_name: 'Math & Geometry', step_number: 17 },
  { platform: 'leetcode', slug: 'spiral-matrix', title: 'Spiral Matrix', difficulty: 'Medium', topic: 'Matrix', pattern_slug: 'matrix-traversal', section_name: 'Math & Geometry', step_number: 17 },
  { platform: 'leetcode', slug: 'set-matrix-zeroes', title: 'Set Matrix Zeroes', difficulty: 'Medium', topic: 'Matrix', pattern_slug: 'matrix-traversal', section_name: 'Math & Geometry', step_number: 17 },

  // Bit Manipulation (5)
  { platform: 'leetcode', slug: 'number-of-1-bits', title: 'Number of 1 Bits', difficulty: 'Easy', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 18 },
  { platform: 'leetcode', slug: 'counting-bits', title: 'Counting Bits', difficulty: 'Easy', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 18 },
  { platform: 'leetcode', slug: 'reverse-bits', title: 'Reverse Bits', difficulty: 'Easy', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 18 },
  { platform: 'leetcode', slug: 'missing-number', title: 'Missing Number', difficulty: 'Easy', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 18 },
  { platform: 'leetcode', slug: 'sum-of-two-integers', title: 'Sum of Two Integers', difficulty: 'Medium', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 18 }
];

// Additional 75 Canonical NeetCode 150 Problems (Blind 75 + these 75 = exact 150)
export const NEETCODE_EXTRA_75_ENTRIES: CuratedProblemEntry[] = [
  // Arrays & Hashing (+1)
  { platform: 'leetcode', slug: 'valid-sudoku', title: 'Valid Sudoku', difficulty: 'Medium', topic: 'Hashing', pattern_slug: 'arrays-hashing', section_name: 'Arrays & Hashing', step_number: 1 },
  // Two Pointers (+2)
  { platform: 'leetcode', slug: 'two-sum-ii-input-array-is-sorted', title: 'Two Sum II - Input Array Is Sorted', difficulty: 'Medium', topic: 'Two Pointers', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },
  { platform: 'leetcode', slug: 'trapping-rain-water', title: 'Trapping Rain Water', difficulty: 'Hard', topic: 'Two Pointers', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },
  // Sliding Window (+2)
  { platform: 'leetcode', slug: 'permutation-in-string', title: 'Permutation in String', difficulty: 'Medium', topic: 'Sliding Window', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },
  { platform: 'leetcode', slug: 'sliding-window-maximum', title: 'Sliding Window Maximum', difficulty: 'Hard', topic: 'Queue', pattern_slug: 'queue-deque', section_name: 'Sliding Window', step_number: 3 },
  // Stack (+6)
  { platform: 'leetcode', slug: 'min-stack', title: 'Min Stack', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'stack', section_name: 'Stack', step_number: 4 },
  { platform: 'leetcode', slug: 'evaluate-reverse-polish-notation', title: 'Evaluate Reverse Polish Notation', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'stack', section_name: 'Stack', step_number: 4 },
  { platform: 'leetcode', slug: 'generate-parentheses', title: 'Generate Parentheses', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Stack', step_number: 4 },
  { platform: 'leetcode', slug: 'daily-temperatures', title: 'Daily Temperatures', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'monotonic-stack', section_name: 'Stack', step_number: 4 },
  { platform: 'leetcode', slug: 'car-fleet', title: 'Car Fleet', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'monotonic-stack', section_name: 'Stack', step_number: 4 },
  { platform: 'leetcode', slug: 'largest-rectangle-in-histogram', title: 'Largest Rectangle in Histogram', difficulty: 'Hard', topic: 'Stack', pattern_slug: 'monotonic-stack', section_name: 'Stack', step_number: 4 },
  // Binary Search (+5)
  { platform: 'leetcode', slug: 'binary-search', title: 'Binary Search', difficulty: 'Easy', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 5 },
  { platform: 'leetcode', slug: 'search-a-2d-matrix', title: 'Search a 2D Matrix', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 5 },
  { platform: 'leetcode', slug: 'koko-eating-bananas', title: 'Koko Eating Bananas', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 5 },
  { platform: 'leetcode', slug: 'time-based-key-value-store', title: 'Time Based Key-Value Store', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 5 },
  { platform: 'leetcode', slug: 'median-of-two-sorted-arrays', title: 'Median of Two Sorted Arrays', difficulty: 'Hard', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 5 },
  // Linked List (+5)
  { platform: 'leetcode', slug: 'copy-list-with-random-pointer', title: 'Copy List with Random Pointer', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'add-two-numbers', title: 'Add Two Numbers', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'find-the-duplicate-number', title: 'Find the Duplicate Number', difficulty: 'Medium', topic: 'Arrays', pattern_slug: 'fast-slow-pointers', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'lru-cache', title: 'LRU Cache', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },
  { platform: 'leetcode', slug: 'reverse-nodes-in-k-group', title: 'Reverse Nodes in k-Group', difficulty: 'Hard', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 6 },
  // Trees (+4)
  { platform: 'leetcode', slug: 'diameter-of-binary-tree', title: 'Diameter of Binary Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'balanced-binary-tree', title: 'Balanced Binary Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'binary-tree-right-side-view', title: 'Binary Tree Right Side View', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-bfs', section_name: 'Trees', step_number: 7 },
  { platform: 'leetcode', slug: 'count-good-nodes-in-binary-tree', title: 'Count Good Nodes in Binary Tree', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Trees', step_number: 7 },
  // Heap (+6)
  { platform: 'leetcode', slug: 'kth-largest-element-in-a-stream', title: 'Kth Largest Element in a Stream', difficulty: 'Easy', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 9 },
  { platform: 'leetcode', slug: 'last-stone-weight', title: 'Last Stone Weight', difficulty: 'Easy', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 9 },
  { platform: 'leetcode', slug: 'k-closest-points-to-origin', title: 'K Closest Points to Origin', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 9 },
  { platform: 'leetcode', slug: 'kth-largest-element-in-an-array', title: 'Kth Largest Element in an Array', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 9 },
  { platform: 'leetcode', slug: 'task-scheduler', title: 'Task Scheduler', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 9 },
  { platform: 'leetcode', slug: 'design-twitter', title: 'Design Twitter', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 9 },
  // Backtracking (+7)
  { platform: 'leetcode', slug: 'subsets', title: 'Subsets', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },
  { platform: 'leetcode', slug: 'permutations', title: 'Permutations', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },
  { platform: 'leetcode', slug: 'subsets-ii', title: 'Subsets II', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },
  { platform: 'leetcode', slug: 'combination-sum-ii', title: 'Combination Sum II', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },
  { platform: 'leetcode', slug: 'palindrome-partitioning', title: 'Palindrome Partitioning', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },
  { platform: 'leetcode', slug: 'letter-combinations-of-a-phone-number', title: 'Letter Combinations of a Phone Number', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },
  { platform: 'leetcode', slug: 'n-queens', title: 'N-Queens', difficulty: 'Hard', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 10 },
  // Graphs (+7)
  { platform: 'leetcode', slug: 'max-area-of-island', title: 'Max Area of Island', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'matrix-traversal', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'surrounded-regions', title: 'Surrounded Regions', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-dfs', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'rotting-oranges', title: 'Rotting Oranges', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-bfs', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'walls-and-gates', title: 'Walls and Gates', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-bfs', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'course-schedule-ii', title: 'Course Schedule II', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'topological-sorting', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'redundant-connection', title: 'Redundant Connection', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'union-find', section_name: 'Graphs', step_number: 11 },
  { platform: 'leetcode', slug: 'word-ladder', title: 'Word Ladder', difficulty: 'Hard', topic: 'Graphs', pattern_slug: 'graph-bfs', section_name: 'Graphs', step_number: 11 },
  // Advanced Graphs (+5)
  { platform: 'leetcode', slug: 'reconstruct-itinerary', title: 'Reconstruct Itinerary', difficulty: 'Hard', topic: 'Graphs', pattern_slug: 'graph-dfs', section_name: 'Advanced Graphs', step_number: 12 },
  { platform: 'leetcode', slug: 'min-cost-to-connect-all-points', title: 'Min Cost to Connect All Points', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'union-find', section_name: 'Advanced Graphs', step_number: 12 },
  { platform: 'leetcode', slug: 'network-delay-time', title: 'Network Delay Time', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-bfs', section_name: 'Advanced Graphs', step_number: 12 },
  { platform: 'leetcode', slug: 'swim-in-rising-water', title: 'Swim in Rising Water', difficulty: 'Hard', topic: 'Graphs', pattern_slug: 'heap-priority-queue', section_name: 'Advanced Graphs', step_number: 12 },
  { platform: 'leetcode', slug: 'cheapest-flights-within-k-stops', title: 'Cheapest Flights Within K Stops', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-bfs', section_name: 'Advanced Graphs', step_number: 12 },
  // 1-D DP (+2)
  { platform: 'leetcode', slug: 'min-cost-climbing-stairs', title: 'Min Cost Climbing Stairs', difficulty: 'Easy', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: '1-D Dynamic Programming', step_number: 13 },
  { platform: 'leetcode', slug: 'partition-equal-subset-sum', title: 'Partition Equal Subset Sum', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: 'knapsack', section_name: '1-D Dynamic Programming', step_number: 13 },
  // 2-D DP (+9)
  { platform: 'leetcode', slug: 'best-time-to-buy-and-sell-stock-with-cooldown', title: 'Best Time to Buy and Sell Stock with Cooldown', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'coin-change-ii', title: 'Coin Change II', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: 'knapsack', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'target-sum', title: 'Target Sum', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: 'knapsack', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'interleaving-string', title: 'Interleaving String', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'longest-increasing-path-in-a-matrix', title: 'Longest Increasing Path in a Matrix', difficulty: 'Hard', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'distinct-subsequences', title: 'Distinct Subsequences', difficulty: 'Hard', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'edit-distance', title: 'Edit Distance', difficulty: 'Hard', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'burst-balloons', title: 'Burst Balloons', difficulty: 'Hard', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },
  { platform: 'leetcode', slug: 'regular-expression-matching', title: 'Regular Expression Matching', difficulty: 'Hard', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: '2-D Dynamic Programming', step_number: 14 },
  // Greedy (+6)
  { platform: 'leetcode', slug: 'jump-game-ii', title: 'Jump Game II', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Greedy', step_number: 15 },
  { platform: 'leetcode', slug: 'gas-station', title: 'Gas Station', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Greedy', step_number: 15 },
  { platform: 'leetcode', slug: 'hand-of-straights', title: 'Hand of Straights', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Greedy', step_number: 15 },
  { platform: 'leetcode', slug: 'merge-triplets-to-form-target-triplet', title: 'Merge Triplets to Form Target Triplet', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Greedy', step_number: 15 },
  { platform: 'leetcode', slug: 'partition-labels', title: 'Partition Labels', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Greedy', step_number: 15 },
  { platform: 'leetcode', slug: 'valid-parenthesis-string', title: 'Valid Parenthesis String', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Greedy', step_number: 15 },
  // Intervals (+1)
  { platform: 'leetcode', slug: 'minimum-interval-to-include-each-query', title: 'Minimum Interval to Include Each Query', difficulty: 'Hard', topic: 'Intervals', pattern_slug: 'intervals', section_name: 'Intervals', step_number: 16 },
  // Math & Geometry (+5)
  { platform: 'leetcode', slug: 'happy-number', title: 'Happy Number', difficulty: 'Easy', topic: 'Math', pattern_slug: 'fast-slow-pointers', section_name: 'Math & Geometry', step_number: 17 },
  { platform: 'leetcode', slug: 'plus-one', title: 'Plus One', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'arrays-hashing', section_name: 'Math & Geometry', step_number: 17 },
  { platform: 'leetcode', slug: 'powx-n', title: 'Pow(x, n)', difficulty: 'Medium', topic: 'Recursion', pattern_slug: 'recursion', section_name: 'Math & Geometry', step_number: 17 },
  { platform: 'leetcode', slug: 'multiply-strings', title: 'Multiply Strings', difficulty: 'Medium', topic: 'Strings', pattern_slug: 'string-algorithms', section_name: 'Math & Geometry', step_number: 17 },
  { platform: 'leetcode', slug: 'detect-squares', title: 'Detect Squares', difficulty: 'Medium', topic: 'Hashing', pattern_slug: 'arrays-hashing', section_name: 'Math & Geometry', step_number: 17 },
  // Bit Manipulation (+2)
  { platform: 'leetcode', slug: 'single-number', title: 'Single Number', difficulty: 'Easy', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 18 },
  { platform: 'leetcode', slug: 'reverse-integer', title: 'Reverse Integer', difficulty: 'Medium', topic: 'Math', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 18 }
];

// Complete 75 Canonical LeetCode 75 Study Plan Problems
export const LEETCODE_75_ENTRIES: CuratedProblemEntry[] = [
  { platform: 'leetcode', slug: 'merge-strings-alternately', title: 'Merge Strings Alternately', difficulty: 'Easy', topic: 'Strings', pattern_slug: 'two-pointers', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'greatest-common-divisor-of-strings', title: 'Greatest Common Divisor of Strings', difficulty: 'Easy', topic: 'Strings', pattern_slug: 'string-algorithms', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'kids-with-the-greatest-number-of-candies', title: 'Kids With the Greatest Number of Candies', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'arrays-hashing', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'can-place-flowers', title: 'Can Place Flowers', difficulty: 'Easy', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'reverse-vowels-of-a-string', title: 'Reverse Vowels of a String', difficulty: 'Easy', topic: 'Strings', pattern_slug: 'two-pointers', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'reverse-words-in-a-string', title: 'Reverse Words in a String', difficulty: 'Medium', topic: 'Strings', pattern_slug: 'two-pointers', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'product-of-array-except-self', title: 'Product of Array Except Self', difficulty: 'Medium', topic: 'Arrays', pattern_slug: 'prefix-sum', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'increasing-triplet-subsequence', title: 'Increasing Triplet Subsequence', difficulty: 'Medium', topic: 'Greedy', pattern_slug: 'greedy', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'string-compression', title: 'String Compression', difficulty: 'Medium', topic: 'Strings', pattern_slug: 'two-pointers', section_name: 'Array / String', step_number: 1 },
  { platform: 'leetcode', slug: 'move-zeroes', title: 'Move Zeroes', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },
  { platform: 'leetcode', slug: 'is-subsequence', title: 'Is Subsequence', difficulty: 'Easy', topic: 'Strings', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },
  { platform: 'leetcode', slug: 'container-with-most-water', title: 'Container With Most Water', difficulty: 'Medium', topic: 'Two Pointers', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },
  { platform: 'leetcode', slug: 'max-number-of-k-sum-pairs', title: 'Max Number of K-Sum Pairs', difficulty: 'Medium', topic: 'Two Pointers', pattern_slug: 'two-pointers', section_name: 'Two Pointers', step_number: 2 },
  { platform: 'leetcode', slug: 'maximum-average-subarray-i', title: 'Maximum Average Subarray I', difficulty: 'Easy', topic: 'Sliding Window', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },
  { platform: 'leetcode', slug: 'maximum-number-of-vowels-in-a-substring-of-given-length', title: 'Maximum Number of Vowels in a Substring of Given Length', difficulty: 'Medium', topic: 'Sliding Window', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },
  { platform: 'leetcode', slug: 'max-consecutive-ones-iii', title: 'Max Consecutive Ones III', difficulty: 'Medium', topic: 'Sliding Window', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },
  { platform: 'leetcode', slug: 'longest-subarray-of-1s-after-deleting-one-element', title: "Longest Subarray of 1's After Deleting One Element", difficulty: 'Medium', topic: 'Sliding Window', pattern_slug: 'sliding-window', section_name: 'Sliding Window', step_number: 3 },
  { platform: 'leetcode', slug: 'find-the-highest-altitude', title: 'Find the Highest Altitude', difficulty: 'Easy', topic: 'Prefix Sum', pattern_slug: 'prefix-sum', section_name: 'Prefix Sum', step_number: 4 },
  { platform: 'leetcode', slug: 'find-pivot-index', title: 'Find Pivot Index', difficulty: 'Easy', topic: 'Prefix Sum', pattern_slug: 'prefix-sum', section_name: 'Prefix Sum', step_number: 4 },
  { platform: 'leetcode', slug: 'find-the-difference-of-two-arrays', title: 'Find the Difference of Two Arrays', difficulty: 'Easy', topic: 'Hashing', pattern_slug: 'arrays-hashing', section_name: 'Hash Map / Set', step_number: 5 },
  { platform: 'leetcode', slug: 'unique-number-of-occurrences', title: 'Unique Number of Occurrences', difficulty: 'Easy', topic: 'Hashing', pattern_slug: 'arrays-hashing', section_name: 'Hash Map / Set', step_number: 5 },
  { platform: 'leetcode', slug: 'determine-if-two-strings-are-close', title: 'Determine if Two Strings Are Close', difficulty: 'Medium', topic: 'Hashing', pattern_slug: 'arrays-hashing', section_name: 'Hash Map / Set', step_number: 5 },
  { platform: 'leetcode', slug: 'equal-row-and-column-pairs', title: 'Equal Row and Column Pairs', difficulty: 'Medium', topic: 'Hashing', pattern_slug: 'arrays-hashing', section_name: 'Hash Map / Set', step_number: 5 },
  { platform: 'leetcode', slug: 'removing-stars-from-a-string', title: 'Removing Stars From a String', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'stack', section_name: 'Stack', step_number: 6 },
  { platform: 'leetcode', slug: 'asteroid-collision', title: 'Asteroid Collision', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'stack', section_name: 'Stack', step_number: 6 },
  { platform: 'leetcode', slug: 'decode-string', title: 'Decode String', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'stack', section_name: 'Stack', step_number: 6 },
  { platform: 'leetcode', slug: 'number-of-recent-calls', title: 'Number of Recent Calls', difficulty: 'Easy', topic: 'Queue', pattern_slug: 'queue-deque', section_name: 'Queue', step_number: 7 },
  { platform: 'leetcode', slug: 'dota2-senate', title: 'Dota2 Senate', difficulty: 'Medium', topic: 'Queue', pattern_slug: 'queue-deque', section_name: 'Queue', step_number: 7 },
  { platform: 'leetcode', slug: 'delete-the-middle-node-of-a-linked-list', title: 'Delete the Middle Node of a Linked List', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'fast-slow-pointers', section_name: 'Linked List', step_number: 8 },
  { platform: 'leetcode', slug: 'odd-even-linked-list', title: 'Odd Even Linked List', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 8 },
  { platform: 'leetcode', slug: 'reverse-linked-list', title: 'Reverse Linked List', difficulty: 'Easy', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Linked List', step_number: 8 },
  { platform: 'leetcode', slug: 'maximum-twin-sum-of-a-linked-list', title: 'Maximum Twin Sum of a Linked List', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'fast-slow-pointers', section_name: 'Linked List', step_number: 8 },
  { platform: 'leetcode', slug: 'maximum-depth-of-binary-tree', title: 'Maximum Depth of Binary Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Binary Tree - DFS', step_number: 9 },
  { platform: 'leetcode', slug: 'leaf-similar-trees', title: 'Leaf-Similar Trees', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Binary Tree - DFS', step_number: 9 },
  { platform: 'leetcode', slug: 'count-good-nodes-in-binary-tree', title: 'Count Good Nodes in Binary Tree', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Binary Tree - DFS', step_number: 9 },
  { platform: 'leetcode', slug: 'path-sum-iii', title: 'Path Sum III', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Binary Tree - DFS', step_number: 9 },
  { platform: 'leetcode', slug: 'longest-zigzag-path-in-a-binary-tree', title: 'Longest ZigZag Path in a Binary Tree', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Binary Tree - DFS', step_number: 9 },
  { platform: 'leetcode', slug: 'lowest-common-ancestor-of-a-binary-tree', title: 'Lowest Common Ancestor of a Binary Tree', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Binary Tree - DFS', step_number: 9 },
  { platform: 'leetcode', slug: 'binary-tree-right-side-view', title: 'Binary Tree Right Side View', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-bfs', section_name: 'Binary Tree - BFS', step_number: 10 },
  { platform: 'leetcode', slug: 'maximum-level-sum-of-a-binary-tree', title: 'Maximum Level Sum of a Binary Tree', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-bfs', section_name: 'Binary Tree - BFS', step_number: 10 },
  { platform: 'leetcode', slug: 'search-in-a-binary-search-tree', title: 'Search in a Binary Search Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'binary-search-trees', section_name: 'Binary Search Tree', step_number: 11 },
  { platform: 'leetcode', slug: 'delete-node-in-a-bst', title: 'Delete Node in a BST', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'binary-search-trees', section_name: 'Binary Search Tree', step_number: 11 },
  { platform: 'leetcode', slug: 'keys-and-rooms', title: 'Keys and Rooms', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-dfs', section_name: 'Graphs - DFS', step_number: 12 },
  { platform: 'leetcode', slug: 'number-of-provinces', title: 'Number of Provinces', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-dfs', section_name: 'Graphs - DFS', step_number: 12 },
  { platform: 'leetcode', slug: 'reorder-routes-to-make-all-paths-lead-to-the-city-zero', title: 'Reorder Routes to Make All Paths Lead to the City Zero', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-dfs', section_name: 'Graphs - DFS', step_number: 12 },
  { platform: 'leetcode', slug: 'evaluate-division', title: 'Evaluate Division', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-dfs', section_name: 'Graphs - DFS', step_number: 12 },
  { platform: 'leetcode', slug: 'nearest-exit-from-entrance-in-maze', title: 'Nearest Exit from Entrance in Maze', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-bfs', section_name: 'Graphs - BFS', step_number: 13 },
  { platform: 'leetcode', slug: 'rotting-oranges', title: 'Rotting Oranges', difficulty: 'Medium', topic: 'Graphs', pattern_slug: 'graph-bfs', section_name: 'Graphs - BFS', step_number: 13 },
  { platform: 'leetcode', slug: 'kth-largest-element-in-an-array', title: 'Kth Largest Element in an Array', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 14 },
  { platform: 'leetcode', slug: 'smallest-number-in-infinite-set', title: 'Smallest Number in Infinite Set', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 14 },
  { platform: 'leetcode', slug: 'maximum-subsequence-score', title: 'Maximum Subsequence Score', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 14 },
  { platform: 'leetcode', slug: 'total-cost-to-hire-k-workers', title: 'Total Cost to Hire K Workers', difficulty: 'Medium', topic: 'Heap', pattern_slug: 'heap-priority-queue', section_name: 'Heap / Priority Queue', step_number: 14 },
  { platform: 'leetcode', slug: 'guess-number-higher-or-lower', title: 'Guess Number Higher or Lower', difficulty: 'Easy', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 15 },
  { platform: 'leetcode', slug: 'successful-pairs-of-spells-and-potions', title: 'Successful Pairs of Spells and Potions', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 15 },
  { platform: 'leetcode', slug: 'find-peak-element', title: 'Find Peak Element', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 15 },
  { platform: 'leetcode', slug: 'koko-eating-bananas', title: 'Koko Eating Bananas', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Binary Search', step_number: 15 },
  { platform: 'leetcode', slug: 'letter-combinations-of-a-phone-number', title: 'Letter Combinations of a Phone Number', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 16 },
  { platform: 'leetcode', slug: 'combination-sum-iii', title: 'Combination Sum III', difficulty: 'Medium', topic: 'Backtracking', pattern_slug: 'backtracking', section_name: 'Backtracking', step_number: 16 },
  { platform: 'leetcode', slug: 'n-th-tribonacci-number', title: 'N-th Tribonacci Number', difficulty: 'Easy', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: 'DP - 1D', step_number: 17 },
  { platform: 'leetcode', slug: 'min-cost-climbing-stairs', title: 'Min Cost Climbing Stairs', difficulty: 'Easy', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: 'DP - 1D', step_number: 17 },
  { platform: 'leetcode', slug: 'house-robber', title: 'House Robber', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: 'DP - 1D', step_number: 17 },
  { platform: 'leetcode', slug: 'domino-and-tromino-tiling', title: 'Domino and Tromino Tiling', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: 'DP - 1D', step_number: 17 },
  { platform: 'leetcode', slug: 'unique-paths', title: 'Unique Paths', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: 'DP - Multidimensional', step_number: 18 },
  { platform: 'leetcode', slug: 'longest-common-subsequence', title: 'Longest Common Subsequence', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: 'DP - Multidimensional', step_number: 18 },
  { platform: 'leetcode', slug: 'best-time-to-buy-and-sell-stock-with-transaction-fee', title: 'Best Time to Buy and Sell Stock with Transaction Fee', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: 'DP - Multidimensional', step_number: 18 },
  { platform: 'leetcode', slug: 'edit-distance', title: 'Edit Distance', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: 'DP - Multidimensional', step_number: 18 },
  { platform: 'leetcode', slug: 'counting-bits', title: 'Counting Bits', difficulty: 'Easy', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 19 },
  { platform: 'leetcode', slug: 'single-number', title: 'Single Number', difficulty: 'Easy', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 19 },
  { platform: 'leetcode', slug: 'minimum-flips-to-make-a-or-b-equal-to-c', title: 'Minimum Flips to Make a OR b Equal to c', difficulty: 'Medium', topic: 'Bit Manipulation', pattern_slug: 'bit-manipulation', section_name: 'Bit Manipulation', step_number: 19 },
  { platform: 'leetcode', slug: 'implement-trie-prefix-tree', title: 'Implement Trie (Prefix Tree)', difficulty: 'Medium', topic: 'Trie', pattern_slug: 'trie', section_name: 'Trie', step_number: 20 },
  { platform: 'leetcode', slug: 'search-suggestions-system', title: 'Search Suggestions System', difficulty: 'Medium', topic: 'Trie', pattern_slug: 'trie', section_name: 'Trie', step_number: 20 },
  { platform: 'leetcode', slug: 'non-overlapping-intervals', title: 'Non-overlapping Intervals', difficulty: 'Medium', topic: 'Intervals', pattern_slug: 'intervals', section_name: 'Intervals', step_number: 21 },
  { platform: 'leetcode', slug: 'minimum-number-of-arrows-to-burst-balloons', title: 'Minimum Number of Arrows to Burst Balloons', difficulty: 'Medium', topic: 'Intervals', pattern_slug: 'intervals', section_name: 'Intervals', step_number: 21 },
  { platform: 'leetcode', slug: 'daily-temperatures', title: 'Daily Temperatures', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'monotonic-stack', section_name: 'Monotonic Stack', step_number: 22 },
  { platform: 'leetcode', slug: 'online-stock-span', title: 'Online Stock Span', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'monotonic-stack', section_name: 'Monotonic Stack', step_number: 22 }
];

// Complete 50 Canonical LeetCode SQL 50 Study Plan Problems
export const LEETCODE_SQL_50_ENTRIES: CuratedProblemEntry[] = [
  { platform: 'leetcode', slug: 'recyclable-and-low-fat-products', title: 'Recyclable and Low Fat Products', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Select', step_number: 1 },
  { platform: 'leetcode', slug: 'find-customer-referee', title: 'Find Customer Referee', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Select', step_number: 1 },
  { platform: 'leetcode', slug: 'big-countries', title: 'Big Countries', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Select', step_number: 1 },
  { platform: 'leetcode', slug: 'article-views-i', title: 'Article Views I', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Select', step_number: 1 },
  { platform: 'leetcode', slug: 'invalid-tweets', title: 'Invalid Tweets', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Select', step_number: 1 },
  { platform: 'leetcode', slug: 'replace-employee-id-with-the-unique-identifier', title: 'Replace Employee ID With The Unique Identifier', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'product-sales-analysis-i', title: 'Product Sales Analysis I', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'customer-who-visited-but-did-not-make-any-transactions', title: 'Customer Who Visited but Did Not Make Any Transactions', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'rising-temperature', title: 'Rising Temperature', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'average-time-of-process-per-machine', title: 'Average Time of Process per Machine', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'employee-bonus', title: 'Employee Bonus', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'students-and-examinations', title: 'Students and Examinations', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'managers-with-at-least-5-direct-reports', title: 'Managers with at Least 5 Direct Reports', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'confirmation-rate', title: 'Confirmation Rate', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Joins', step_number: 2 },
  { platform: 'leetcode', slug: 'not-boring-movies', title: 'Not Boring Movies', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Aggregate Functions', step_number: 3 },
  { platform: 'leetcode', slug: 'average-selling-price', title: 'Average Selling Price', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Aggregate Functions', step_number: 3 },
  { platform: 'leetcode', slug: 'project-employees-i', title: 'Project Employees I', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Aggregate Functions', step_number: 3 },
  { platform: 'leetcode', slug: 'percentage-of-users-attended-a-contest', title: 'Percentage of Users Attended a Contest', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Aggregate Functions', step_number: 3 },
  { platform: 'leetcode', slug: 'queries-quality-and-percentage', title: 'Queries Quality and Percentage', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Aggregate Functions', step_number: 3 },
  { platform: 'leetcode', slug: 'monthly-transactions-i', title: 'Monthly Transactions I', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Aggregate Functions', step_number: 3 },
  { platform: 'leetcode', slug: 'immediate-food-delivery-ii', title: 'Immediate Food Delivery II', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Aggregate Functions', step_number: 3 },
  { platform: 'leetcode', slug: 'game-play-analysis-iv', title: 'Game Play Analysis IV', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Basic Aggregate Functions', step_number: 3 },
  { platform: 'leetcode', slug: 'number-of-unique-subjects-taught-by-each-teacher', title: 'Number of Unique Subjects Taught by Each Teacher', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Sorting and Grouping', step_number: 4 },
  { platform: 'leetcode', slug: 'user-activity-for-the-past-30-days-i', title: 'User Activity for the Past 30 Days I', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Sorting and Grouping', step_number: 4 },
  { platform: 'leetcode', slug: 'product-sales-analysis-iii', title: 'Product Sales Analysis III', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Sorting and Grouping', step_number: 4 },
  { platform: 'leetcode', slug: 'classes-more-than-5-students', title: 'Classes More Than 5 Students', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Sorting and Grouping', step_number: 4 },
  { platform: 'leetcode', slug: 'find-followers-count', title: 'Find Followers Count', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Sorting and Grouping', step_number: 4 },
  { platform: 'leetcode', slug: 'biggest-single-number', title: 'Biggest Single Number', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Sorting and Grouping', step_number: 4 },
  { platform: 'leetcode', slug: 'customers-who-bought-all-products', title: 'Customers Who Bought All Products', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Sorting and Grouping', step_number: 4 },
  { platform: 'leetcode', slug: 'the-number-of-employees-which-report-to-each-employee', title: 'The Number of Employees Which Report to Each Employee', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced Select and Joins', step_number: 5 },
  { platform: 'leetcode', slug: 'primary-department-for-each-employee', title: 'Primary Department for Each Employee', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced Select and Joins', step_number: 5 },
  { platform: 'leetcode', slug: 'triangle-judgement', title: 'Triangle Judgement', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced Select and Joins', step_number: 5 },
  { platform: 'leetcode', slug: 'consecutive-numbers', title: 'Consecutive Numbers', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced Select and Joins', step_number: 5 },
  { platform: 'leetcode', slug: 'product-price-at-a-given-date', title: 'Product Price at a Given Date', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced Select and Joins', step_number: 5 },
  { platform: 'leetcode', slug: 'last-person-to-fit-in-the-bus', title: 'Last Person to Fit in the Bus', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced Select and Joins', step_number: 5 },
  { platform: 'leetcode', slug: 'count-salary-categories', title: 'Count Salary Categories', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced Select and Joins', step_number: 5 },
  { platform: 'leetcode', slug: 'employees-whose-manager-left-the-company', title: 'Employees Whose Manager Left the Company', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Subqueries', step_number: 6 },
  { platform: 'leetcode', slug: 'exchange-seats', title: 'Exchange Seats', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Subqueries', step_number: 6 },
  { platform: 'leetcode', slug: 'movie-rating', title: 'Movie Rating', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Subqueries', step_number: 6 },
  { platform: 'leetcode', slug: 'restaurant-growth', title: 'Restaurant Growth', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Subqueries', step_number: 6 },
  { platform: 'leetcode', slug: 'friend-requests-ii-who-has-the-most-friends', title: 'Friend Requests II: Who Has the Most Friends', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Subqueries', step_number: 6 },
  { platform: 'leetcode', slug: 'investments-in-2016', title: 'Investments in 2016', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Subqueries', step_number: 6 },
  { platform: 'leetcode', slug: 'department-top-three-salaries', title: 'Department Top Three Salaries', difficulty: 'Hard', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Subqueries', step_number: 6 },
  { platform: 'leetcode', slug: 'fix-names-in-a-table', title: 'Fix Names in a Table', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced String Functions', step_number: 7 },
  { platform: 'leetcode', slug: 'patients-with-a-condition', title: 'Patients With a Condition', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced String Functions', step_number: 7 },
  { platform: 'leetcode', slug: 'delete-duplicate-emails', title: 'Delete Duplicate Emails', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced String Functions', step_number: 7 },
  { platform: 'leetcode', slug: 'second-highest-salary', title: 'Second Highest Salary', difficulty: 'Medium', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced String Functions', step_number: 7 },
  { platform: 'leetcode', slug: 'group-sold-products-by-the-date', title: 'Group Sold Products By The Date', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced String Functions', step_number: 7 },
  { platform: 'leetcode', slug: 'list-the-products-ordered-in-a-period', title: 'List the Products Ordered in a Period', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced String Functions', step_number: 7 },
  { platform: 'leetcode', slug: 'find-users-with-valid-e-mails', title: 'Find Users With Valid E-Mails', difficulty: 'Easy', topic: 'SQL', pattern_slug: 'arrays-hashing', section_name: 'Advanced String Functions', step_number: 7 }
];

// All 26 AtCoder Educational DP Contest Problems (dp_a through dp_z)
export const ATCODER_EDP_26_ENTRIES: CuratedProblemEntry[] = [
  ['dp_a', 'Frog 1', 'Easy'], ['dp_b', 'Frog 2', 'Easy'], ['dp_c', 'Vacation', 'Easy'],
  ['dp_d', 'Knapsack 1', 'Medium'], ['dp_e', 'Knapsack 2', 'Medium'], ['dp_f', 'LCS', 'Medium'],
  ['dp_g', 'Longest Path', 'Medium'], ['dp_h', 'Grid 1', 'Medium'], ['dp_i', 'Coins', 'Medium'],
  ['dp_j', 'Sushi', 'Hard'], ['dp_k', 'Stones', 'Medium'], ['dp_l', 'Deque', 'Medium'],
  ['dp_m', 'Candies', 'Medium'], ['dp_n', 'Slimes', 'Medium'], ['dp_o', 'Matching', 'Hard'],
  ['dp_p', 'Independent Set', 'Medium'], ['dp_q', 'Flowers', 'Hard'], ['dp_r', 'Walk', 'Hard'],
  ['dp_s', 'Digit Sum', 'Hard'], ['dp_t', 'Permutation', 'Hard'], ['dp_u', 'Grouping', 'Hard'],
  ['dp_v', 'Subtree', 'Hard'], ['dp_w', 'Intervals', 'Hard'], ['dp_x', 'Tower', 'Hard'],
  ['dp_y', 'Grid 2', 'Hard'], ['dp_z', 'Frog 3', 'Hard']
].map(([task, title, difficulty], idx) => ({
  platform: 'atcoder' as const,
  slug: `dp/${task}`,
  title,
  difficulty: difficulty as 'Easy' | 'Medium' | 'Hard',
  topic: 'Dynamic Programming',
  pattern_slug: idx >= 3 && idx <= 4 ? 'knapsack' : idx >= 5 && idx <= 7 ? '2d-dp' : 'dynamic-programming',
  section_name: 'AtCoder Educational DP Contest',
  step_number: idx + 1
}));

// Extra Top Interview 100 Problems (combined with Blind 75 subset -> exact 50 and exact 100)
export const TOP_INTERVIEW_EXTRA_ENTRIES: CuratedProblemEntry[] = [
  { platform: 'leetcode', slug: 'roman-to-integer', title: 'Roman to Integer', difficulty: 'Easy', topic: 'Strings', pattern_slug: 'arrays-hashing', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'longest-common-prefix', title: 'Longest Common Prefix', difficulty: 'Easy', topic: 'Strings', pattern_slug: 'string-algorithms', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'remove-duplicates-from-sorted-array', title: 'Remove Duplicates from Sorted Array', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'two-pointers', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'majority-element', title: 'Majority Element', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'arrays-hashing', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'rotate-array', title: 'Rotate Array', difficulty: 'Medium', topic: 'Arrays', pattern_slug: 'two-pointers', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'merge-sorted-array', title: 'Merge Sorted Array', difficulty: 'Easy', topic: 'Arrays', pattern_slug: 'two-pointers', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'first-missing-positive', title: 'First Missing Positive', difficulty: 'Hard', topic: 'Arrays', pattern_slug: 'arrays-hashing', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'subarray-sum-equals-k', title: 'Subarray Sum Equals K', difficulty: 'Medium', topic: 'Prefix Sum', pattern_slug: 'prefix-sum', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'sort-colors', title: 'Sort Colors', difficulty: 'Medium', topic: 'Arrays', pattern_slug: 'two-pointers', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'next-permutation', title: 'Next Permutation', difficulty: 'Medium', topic: 'Arrays', pattern_slug: 'two-pointers', section_name: 'Top Interview', step_number: 1 },
  { platform: 'leetcode', slug: 'find-first-and-last-position-of-element-in-sorted-array', title: 'Find First and Last Position of Element in Sorted Array', difficulty: 'Medium', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'search-insert-position', title: 'Search Insert Position', difficulty: 'Easy', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'sqrtx', title: 'Sqrt(x)', difficulty: 'Easy', topic: 'Binary Search', pattern_slug: 'binary-search', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'palindrome-linked-list', title: 'Palindrome Linked List', difficulty: 'Easy', topic: 'Linked Lists', pattern_slug: 'fast-slow-pointers', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'intersection-of-two-linked-lists', title: 'Intersection of Two Linked Lists', difficulty: 'Easy', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'sort-list', title: 'Sort List', difficulty: 'Medium', topic: 'Linked Lists', pattern_slug: 'linked-lists', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'symmetric-tree', title: 'Symmetric Tree', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'binary-tree-inorder-traversal', title: 'Binary Tree Inorder Traversal', difficulty: 'Easy', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'binary-tree-zigzag-level-order-traversal', title: 'Binary Tree Zigzag Level Order Traversal', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-bfs', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'populating-next-right-pointers-in-each-node', title: 'Populating Next Right Pointers in Each Node', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-bfs', section_name: 'Top Interview', step_number: 2 },
  { platform: 'leetcode', slug: 'flatten-binary-tree-to-linked-list', title: 'Flatten Binary Tree to Linked List', difficulty: 'Medium', topic: 'Trees', pattern_slug: 'tree-dfs', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'basic-calculator', title: 'Basic Calculator', difficulty: 'Hard', topic: 'Stack', pattern_slug: 'stack', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'basic-calculator-ii', title: 'Basic Calculator II', difficulty: 'Medium', topic: 'Stack', pattern_slug: 'stack', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'longest-valid-parentheses', title: 'Longest Valid Parentheses', difficulty: 'Hard', topic: 'Stack', pattern_slug: 'stack', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'maximal-rectangle', title: 'Maximal Rectangle', difficulty: 'Hard', topic: 'Stack', pattern_slug: 'monotonic-stack', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'perfect-squares', title: 'Perfect Squares', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '1d-dp', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'minimum-path-sum', title: 'Minimum Path Sum', difficulty: 'Medium', topic: 'Dynamic Programming', pattern_slug: '2d-dp', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'pascals-triangle', title: "Pascal's Triangle", difficulty: 'Easy', topic: 'Arrays', pattern_slug: '1d-dp', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'fizz-buzz', title: 'Fizz Buzz', difficulty: 'Easy', topic: 'Math', pattern_slug: 'arrays-hashing', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'count-primes', title: 'Count Primes', difficulty: 'Medium', topic: 'Math', pattern_slug: 'arrays-hashing', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'factorial-trailing-zeroes', title: 'Factorial Trailing Zeroes', difficulty: 'Medium', topic: 'Math', pattern_slug: 'recursion', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'power-of-three', title: 'Power of Three', difficulty: 'Easy', topic: 'Math', pattern_slug: 'recursion', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'excel-sheet-column-number', title: 'Excel Sheet Column Number', difficulty: 'Easy', topic: 'Math', pattern_slug: 'string-algorithms', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'implement-queue-using-stacks', title: 'Implement Queue using Stacks', difficulty: 'Easy', topic: 'Queue', pattern_slug: 'queue-deque', section_name: 'Top Interview', step_number: 3 },
  { platform: 'leetcode', slug: 'design-circular-queue', title: 'Design Circular Queue', difficulty: 'Medium', topic: 'Queue', pattern_slug: 'queue-deque', section_name: 'Top Interview', step_number: 3 }
];

export const ALL_CURATED_ENTRIES: CuratedProblemEntry[] = [
  ...BLIND_75_ENTRIES,
  ...NEETCODE_EXTRA_75_ENTRIES,
  ...LEETCODE_75_ENTRIES,
  ...LEETCODE_SQL_50_ENTRIES,
  ...ATCODER_EDP_26_ENTRIES,
  ...TOP_INTERVIEW_EXTRA_ENTRIES
];

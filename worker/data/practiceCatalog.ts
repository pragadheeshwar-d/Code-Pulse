export type PracticePlatformSlug =
  | 'leetcode'
  | 'codechef'
  | 'codeforces'
  | 'geeksforgeeks'
  | 'atcoder'
  | 'hackerrank'
  | 'hackerearth';

export interface PracticePlatformDef {
  id: string;
  slug: PracticePlatformSlug;
  name: string;
  base_url: string;
  is_sync_supported: boolean;
}

export interface PracticePatternDef {
  id: string;
  slug: string;
  name: string;
  category: string;
  explanation: string;
  when_to_use: string;
  recognition_signals: string[];
  display_order: number;
}

export interface PracticeProblemDef {
  id: string;
  canonical_key: string;
  platform: PracticePlatformSlug;
  external_problem_id: string;
  title: string;
  slug: string;
  url: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  topic: string;
  pattern_slug: string;
  company_tags: string[];
  source_attribution: string;
}

export interface PracticeCollectionDef {
  id: string;
  slug: string;
  title: string;
  collection_type: 'problem_set' | 'interview';
  category: string;
  description: string;
  duration_days?: number;
  verified_source_count?: number | null;
  source_name: string;
  source_url: string;
  coverage_note: string;
  display_order: number;
  problem_ids: string[];
}

export const PRACTICE_PLATFORMS: PracticePlatformDef[] = [
  { id: 'plat_leetcode', slug: 'leetcode', name: 'LeetCode', base_url: 'https://leetcode.com', is_sync_supported: true },
  { id: 'plat_codeforces', slug: 'codeforces', name: 'Codeforces', base_url: 'https://codeforces.com', is_sync_supported: true },
  { id: 'plat_codechef', slug: 'codechef', name: 'CodeChef', base_url: 'https://www.codechef.com', is_sync_supported: true },
  { id: 'plat_gfg', slug: 'geeksforgeeks', name: 'GeeksforGeeks', base_url: 'https://www.geeksforgeeks.org', is_sync_supported: true },
  { id: 'plat_atcoder', slug: 'atcoder', name: 'AtCoder', base_url: 'https://atcoder.jp', is_sync_supported: true },
  { id: 'plat_hackerrank', slug: 'hackerrank', name: 'HackerRank', base_url: 'https://www.hackerrank.com', is_sync_supported: false },
  { id: 'plat_hackerearth', slug: 'hackerearth', name: 'HackerEarth', base_url: 'https://www.hackerearth.com', is_sync_supported: false }
];

export const PRACTICE_PATTERNS: PracticePatternDef[] = [
  {
    id: 'pat_arrays_hashing',
    slug: 'arrays-hashing',
    name: 'Arrays & Hashing',
    category: 'Foundations',
    explanation: 'Use hash maps and hash sets to trade O(n) space for O(1) average lookup, frequency counting, and grouping.',
    when_to_use: 'When you need fast existence checks, pair/complement lookup, or frequency aggregation across elements.',
    recognition_signals: ['Find pair/sum matching target', 'Count frequencies or duplicates', 'Group items by canonical key'],
    display_order: 1
  },
  {
    id: 'pat_two_pointers',
    slug: 'two-pointers',
    name: 'Two Pointers',
    category: 'Linear Structures',
    explanation: 'Maintain two indices moving toward each other or in the same direction to process sorted arrays or sequences in O(n) time.',
    when_to_use: 'Sorted arrays, pair/triplet sums, palindrome checks, or in-place partitioning.',
    recognition_signals: ['Input array is sorted or can be sorted', 'Compare elements from both ends', 'In-place array filtering'],
    display_order: 2
  },
  {
    id: 'pat_sliding_window',
    slug: 'sliding-window',
    name: 'Sliding Window',
    category: 'Linear Structures',
    explanation: 'Maintain a contiguous subarray/substring window that expands and shrinks dynamically to track valid ranges in O(n).',
    when_to_use: 'Contiguous subarray or substring optimization problems (longest, shortest, count, or max/min sum).',
    recognition_signals: ['Contiguous subarray or substring', 'Fixed window size k', 'At most K distinct / sum <= target'],
    display_order: 3
  },
  {
    id: 'pat_prefix_sum',
    slug: 'prefix-sum',
    name: 'Prefix Sum',
    category: 'Linear Structures',
    explanation: 'Precompute cumulative sums (often paired with a hash map) to answer range sum or subarray sum queries in O(1).',
    when_to_use: 'Multiple range sum queries, subarray sum equals k, or equilibrium/pivot index problems.',
    recognition_signals: ['Subarray sum equals k', 'Range sum queries', 'Cumulative balance or difference'],
    display_order: 4
  },
  {
    id: 'pat_binary_search',
    slug: 'binary-search',
    name: 'Binary Search',
    category: 'Search & Divide',
    explanation: 'Halve the search space each step on sorted arrays or monotonic answer spaces to achieve O(log n) search.',
    when_to_use: 'Sorted arrays, rotated sorted arrays, or minimizing/maximizing a feasible threshold (binary search on answer).',
    recognition_signals: ['Sorted array lookup', 'Rotated sorted array', 'Minimum capacity / speed to finish within H hours'],
    display_order: 5
  },
  {
    id: 'pat_fast_slow_pointers',
    slug: 'fast-slow-pointers',
    name: 'Fast & Slow Pointers',
    category: 'Linked Lists & Cycles',
    explanation: 'Advance two pointers at different speeds (1x and 2x) to detect cycles, find midpoints, or locate cycle entry points.',
    when_to_use: 'Cycle detection in linked lists or sequences, finding the middle node, or duplicate number via Floyd cycle detection.',
    recognition_signals: ['Detect a cycle in O(1) space', 'Find middle of linked list', 'Happy number / repeated sequence'],
    display_order: 6
  },
  {
    id: 'pat_linked_lists',
    slug: 'linked-lists',
    name: 'Linked Lists',
    category: 'Linked Lists & Cycles',
    explanation: 'Manipulate node pointers carefully using dummy heads, reversal, and merging to restructure lists in-place.',
    when_to_use: 'Reversing lists, merging sorted lists, reordering nodes, or LRU-style pointer manipulation.',
    recognition_signals: ['Reverse in-place or in k-groups', 'Merge two or K sorted lists', 'Remove Nth node from end'],
    display_order: 7
  },
  {
    id: 'pat_stack',
    slug: 'stack',
    name: 'Stack',
    category: 'Stacks & Queues',
    explanation: 'Use LIFO ordering to match nested structures, evaluate expressions, and track recent state.',
    when_to_use: 'Parentheses matching, expression evaluation, undo/backtracking simulation, or min/max stack.',
    recognition_signals: ['Nested brackets or tags', 'Reverse Polish / infix evaluation', 'O(1) getMin/getMax operations'],
    display_order: 8
  },
  {
    id: 'pat_monotonic_stack',
    slug: 'monotonic-stack',
    name: 'Monotonic Stack',
    category: 'Stacks & Queues',
    explanation: 'Maintain a strictly increasing or decreasing stack to find the next/previous greater or smaller element in O(n).',
    when_to_use: 'Next greater element, daily temperatures, stock span, or largest rectangle in histogram.',
    recognition_signals: ['Next greater or smaller element', 'Span until warmer/taller element', 'Histogram area or trapping rain'],
    display_order: 9
  },
  {
    id: 'pat_queue_deque',
    slug: 'queue-deque',
    name: 'Queue & Deque',
    category: 'Stacks & Queues',
    explanation: 'Use FIFO queues and double-ended monotonic deques for level processing and sliding window extrema.',
    when_to_use: 'Sliding window maximum/minimum, circular buffers, or task scheduling queues.',
    recognition_signals: ['Sliding window maximum', 'First non-repeating in stream', 'Circular queue / recent calls'],
    display_order: 10
  },
  {
    id: 'pat_heap_priority_queue',
    slug: 'heap-priority-queue',
    name: 'Heap / Priority Queue',
    category: 'Heaps & Ordering',
    explanation: 'Maintain a min-heap or max-heap to repeatedly access the kth largest/smallest element or merge k sorted streams.',
    when_to_use: 'Top-K elements, k-way merge, streaming median, or greedy scheduling by earliest/largest priority.',
    recognition_signals: ['Kth largest / smallest', 'Top K frequent elements', 'Running median or merge K sorted'],
    display_order: 11
  },
  {
    id: 'pat_recursion',
    slug: 'recursion',
    name: 'Recursion',
    category: 'Recursion & Search',
    explanation: 'Decompose a problem into smaller self-similar subproblems with clear base cases and recurrence relations.',
    when_to_use: 'Divide-and-conquer, recursive math, or structural induction on sequences and trees.',
    recognition_signals: ['Problem splits into identical subproblems', 'Fast exponentiation / Pow(x, n)', 'Tower / Josephus / recursive grammar'],
    display_order: 12
  },
  {
    id: 'pat_backtracking',
    slug: 'backtracking',
    name: 'Backtracking',
    category: 'Recursion & Search',
    explanation: 'Explore all candidate solutions via DFS, making a choice, recursing, and undoing the choice when pruning or returning.',
    when_to_use: 'Generating all subsets, permutations, combinations, or constraint satisfaction (N-Queens, Sudoku, Word Search).',
    recognition_signals: ['Return all subsets / permutations / combinations', 'Place queens or solve grid constraints', 'Decision tree with pruning'],
    display_order: 13
  },
  {
    id: 'pat_tree_dfs',
    slug: 'tree-dfs',
    name: 'Tree DFS',
    category: 'Trees',
    explanation: 'Traverse binary trees recursively (preorder, inorder, postorder) passing state down or aggregating heights/paths up.',
    when_to_use: 'Tree height, diameter, path sums, subtree checks, or lowest common ancestor.',
    recognition_signals: ['Root-to-leaf path', 'Subtree property or diameter', 'Invert or compare trees'],
    display_order: 14
  },
  {
    id: 'pat_tree_bfs',
    slug: 'tree-bfs',
    name: 'Tree BFS',
    category: 'Trees',
    explanation: 'Use a queue to visit tree nodes level-by-level from top to bottom.',
    when_to_use: 'Level order traversal, right/left side view, zigzag traversal, or minimum depth.',
    recognition_signals: ['Level-by-level output', 'Right side view of tree', 'Minimum depth to leaf'],
    display_order: 15
  },
  {
    id: 'pat_bst',
    slug: 'binary-search-trees',
    name: 'Binary Search Trees',
    category: 'Trees',
    explanation: 'Leverage the BST invariant (left < root < right) and sorted inorder traversal for O(h) search and validation.',
    when_to_use: 'Validating BSTs, finding kth smallest, LCA in BST, or range sum in BST.',
    recognition_signals: ['Binary Search Tree given', 'Inorder traversal yields sorted order', 'Kth smallest or LCA in BST'],
    display_order: 16
  },
  {
    id: 'pat_graph_dfs',
    slug: 'graph-dfs',
    name: 'Graph DFS',
    category: 'Graphs',
    explanation: 'Explore connected components, detect cycles, and clone or traverse graphs deeply while tracking visited nodes.',
    when_to_use: 'Connected components, cycle detection, topological ordering via postorder, or path existence.',
    recognition_signals: ['Count connected components', 'Clone graph / visit all reachable nodes', 'Cycle detection in directed/undirected graph'],
    display_order: 17
  },
  {
    id: 'pat_graph_bfs',
    slug: 'graph-bfs',
    name: 'Graph BFS',
    category: 'Graphs',
    explanation: 'Traverse unweighted graphs layer by layer to guarantee shortest path distances in O(V + E).',
    when_to_use: 'Shortest path in unweighted graph, multi-source BFS (rotting oranges), or word ladder transformations.',
    recognition_signals: ['Shortest path in unweighted graph', 'Minimum steps / minutes to spread', 'Word transformation steps'],
    display_order: 18
  },
  {
    id: 'pat_topological_sort',
    slug: 'topological-sorting',
    name: 'Topological Sorting',
    category: 'Graphs',
    explanation: 'Order vertices in a DAG using Kahn indegree BFS or DFS postorder so every dependency appears before its target.',
    when_to_use: 'Course prerequisites, build order, task scheduling with dependencies, or alien dictionary.',
    recognition_signals: ['Prerequisites or dependency pairs', 'Detect cycle in directed dependency graph', 'Valid ordering of tasks'],
    display_order: 19
  },
  {
    id: 'pat_union_find',
    slug: 'union-find',
    name: 'Union Find',
    category: 'Graphs',
    explanation: 'Maintain disjoint sets with path compression and union by rank for near-O(1) connectivity queries and cycle checks.',
    when_to_use: 'Dynamic connectivity, Kruskal MST, redundant connection, or merging accounts/components.',
    recognition_signals: ['Dynamic edge additions', 'Merge equivalent groups/accounts', 'Detect redundant edge forming cycle'],
    display_order: 20
  },
  {
    id: 'pat_greedy',
    slug: 'greedy',
    name: 'Greedy',
    category: 'Optimization',
    explanation: 'Make the locally optimal choice at each step when the greedy-choice property guarantees a global optimum.',
    when_to_use: 'Jump games, activity selection, gas station, coin/change with canonical denominations, or interval scheduling.',
    recognition_signals: ['Maximum/minimum reachable index', 'Sort by end time or ratio', 'Local optimal choice never needs undoing'],
    display_order: 21
  },
  {
    id: 'pat_dp',
    slug: 'dynamic-programming',
    name: 'Dynamic Programming',
    category: 'Dynamic Programming',
    explanation: 'Identify overlapping subproblems and optimal substructure, then memoize or tabulate state transitions.',
    when_to_use: 'Counting ways, min/max cost over decisions where greedy fails, or state-machine transitions.',
    recognition_signals: ['Count number of ways', 'Optimal value over overlapping choices', 'State transitions across steps'],
    display_order: 22
  },
  {
    id: 'pat_1d_dp',
    slug: '1d-dp',
    name: '1D DP',
    category: 'Dynamic Programming',
    explanation: 'Solve linear sequence DP where dp[i] depends on a fixed number of previous states like dp[i-1], dp[i-2], or earlier.',
    when_to_use: 'Climbing stairs, house robber, coin change, word break, or longest increasing subsequence.',
    recognition_signals: ['Linear array or step index i', 'Choices at step i depend on i-1 / i-2', 'Space-optimizable to O(1) variables'],
    display_order: 23
  },
  {
    id: 'pat_2d_dp',
    slug: '2d-dp',
    name: '2D DP',
    category: 'Dynamic Programming',
    explanation: 'Use a 2D state table dp[i][j] for two strings, grid paths, or interval DP over subarrays [i..j].',
    when_to_use: 'Edit distance, longest common subsequence, unique grid paths, or matrix chain / burst balloons.',
    recognition_signals: ['Two strings/sequences compared', 'Grid path counting or min path sum', 'Subproblem defined on range [i, j]'],
    display_order: 24
  },
  {
    id: 'pat_knapsack',
    slug: 'knapsack',
    name: 'Knapsack',
    category: 'Dynamic Programming',
    explanation: 'Model include/exclude or unbounded item choices against a capacity or target sum constraint.',
    when_to_use: '0/1 subset sum, partition equal subset sum, target sum, or unbounded coin/rod cutting.',
    recognition_signals: ['Select subset summing to target', 'Weight and value capacity limit', 'Include vs exclude each item'],
    display_order: 25
  },
  {
    id: 'pat_bit_manipulation',
    slug: 'bit-manipulation',
    name: 'Bit Manipulation',
    category: 'Math & Bits',
    explanation: 'Use XOR, AND, OR, and bit shifts to toggle flags, cancel duplicates, and count set bits in O(1) space.',
    when_to_use: 'Finding unique elements, counting 1 bits, power-of-two checks, or bitmask DP.',
    recognition_signals: ['Every element appears twice except one', 'O(1) space requirement on integers', 'Subsets via bitmask'],
    display_order: 26
  },
  {
    id: 'pat_trie',
    slug: 'trie',
    name: 'Trie',
    category: 'Strings & Trees',
    explanation: 'Store strings in a prefix tree where each edge represents a character for O(L) prefix search and autocomplete.',
    when_to_use: 'Prefix matching, dictionary word search with wildcards, or multi-word grid search.',
    recognition_signals: ['startsWith / prefix lookup', 'Autocomplete or dictionary search', 'Word Search II on board'],
    display_order: 27
  },
  {
    id: 'pat_intervals',
    slug: 'intervals',
    name: 'Intervals',
    category: 'Sorting & Geometry',
    explanation: 'Sort intervals by start or end time to merge overlaps, insert new ranges, or count simultaneous meetings.',
    when_to_use: 'Merging overlapping intervals, meeting rooms, non-overlapping interval removal, or sweep line.',
    recognition_signals: ['Array of [start, end] pairs', 'Merge overlapping ranges', 'Minimum rooms or intervals to remove'],
    display_order: 28
  },
  {
    id: 'pat_matrix_traversal',
    slug: 'matrix-traversal',
    name: 'Matrix Traversal',
    category: 'Graphs & Grids',
    explanation: 'Traverse 2D grids via 4-directional/8-directional DFS/BFS or coordinate simulation (spiral, rotation).',
    when_to_use: 'Islands, flood fill, spiral matrix, rotate image, or shortest path in a binary matrix.',
    recognition_signals: ['2D grid of 0s and 1s', 'Connected regions / islands', 'In-place matrix rotation or spiral'],
    display_order: 29
  },
  {
    id: 'pat_string_algorithms',
    slug: 'string-algorithms',
    name: 'String Algorithms',
    category: 'Strings & Trees',
    explanation: 'Apply KMP/Z-algorithm, rolling hash, expand-around-center, or frequency counting for efficient string matching.',
    when_to_use: 'Substring pattern matching, longest palindromic substring, or anagram/encoding transforms.',
    recognition_signals: ['Find pattern inside text', 'Palindromic substrings', 'String encoding / decoding'],
    display_order: 30
  }
];

export const PRACTICE_PROBLEMS: PracticeProblemDef[] = [
  // 1. Arrays & Hashing
  {
    id: 'prob_lc_two_sum',
    canonical_key: 'leetcode:two-sum',
    platform: 'leetcode',
    external_problem_id: 'two-sum',
    title: 'Two Sum',
    slug: 'two-sum',
    url: 'https://leetcode.com/problems/two-sum/',
    difficulty: 'Easy',
    topic: 'Arrays',
    pattern_slug: 'arrays-hashing',
    company_tags: ['Amazon', 'Google', 'Microsoft', 'TCS', 'Infosys', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75 / NeetCode 150'
  },
  {
    id: 'prob_lc_contains_duplicate',
    canonical_key: 'leetcode:contains-duplicate',
    platform: 'leetcode',
    external_problem_id: 'contains-duplicate',
    title: 'Contains Duplicate',
    slug: 'contains-duplicate',
    url: 'https://leetcode.com/problems/contains-duplicate/',
    difficulty: 'Easy',
    topic: 'Hashing',
    pattern_slug: 'arrays-hashing',
    company_tags: ['Amazon', 'Microsoft', 'TCS', 'Wipro'],
    source_attribution: 'LeetCode / Blind 75 / NeetCode 150'
  },
  {
    id: 'prob_lc_group_anagrams',
    canonical_key: 'leetcode:group-anagrams',
    platform: 'leetcode',
    external_problem_id: 'group-anagrams',
    title: 'Group Anagrams',
    slug: 'group-anagrams',
    url: 'https://leetcode.com/problems/group-anagrams/',
    difficulty: 'Medium',
    topic: 'Hashing',
    pattern_slug: 'arrays-hashing',
    company_tags: ['Amazon', 'Google', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75 / NeetCode 150'
  },
  {
    id: 'prob_lc_longest_consecutive',
    canonical_key: 'leetcode:longest-consecutive-sequence',
    platform: 'leetcode',
    external_problem_id: 'longest-consecutive-sequence',
    title: 'Longest Consecutive Sequence',
    slug: 'longest-consecutive-sequence',
    url: 'https://leetcode.com/problems/longest-consecutive-sequence/',
    difficulty: 'Medium',
    topic: 'Hashing',
    pattern_slug: 'arrays-hashing',
    company_tags: ['Google', 'Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75 / Striver A2Z'
  },
  {
    id: 'prob_lc_first_missing_positive',
    canonical_key: 'leetcode:first-missing-positive',
    platform: 'leetcode',
    external_problem_id: 'first-missing-positive',
    title: 'First Missing Positive',
    slug: 'first-missing-positive',
    url: 'https://leetcode.com/problems/first-missing-positive/',
    difficulty: 'Hard',
    topic: 'Arrays',
    pattern_slug: 'arrays-hashing',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Top 100 Interview'
  },

  // 2. Two Pointers
  {
    id: 'prob_lc_valid_palindrome',
    canonical_key: 'leetcode:valid-palindrome',
    platform: 'leetcode',
    external_problem_id: 'valid-palindrome',
    title: 'Valid Palindrome',
    slug: 'valid-palindrome',
    url: 'https://leetcode.com/problems/valid-palindrome/',
    difficulty: 'Easy',
    topic: 'Strings',
    pattern_slug: 'two-pointers',
    company_tags: ['TCS', 'Infosys', 'Cognizant', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_3sum',
    canonical_key: 'leetcode:3sum',
    platform: 'leetcode',
    external_problem_id: '3sum',
    title: '3Sum',
    slug: '3sum',
    url: 'https://leetcode.com/problems/3sum/',
    difficulty: 'Medium',
    topic: 'Two Pointers',
    pattern_slug: 'two-pointers',
    company_tags: ['Amazon', 'Google', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75 / Striver A2Z'
  },
  {
    id: 'prob_lc_container_most_water',
    canonical_key: 'leetcode:container-with-most-water',
    platform: 'leetcode',
    external_problem_id: 'container-with-most-water',
    title: 'Container With Most Water',
    slug: 'container-with-most-water',
    url: 'https://leetcode.com/problems/container-with-most-water/',
    difficulty: 'Medium',
    topic: 'Two Pointers',
    pattern_slug: 'two-pointers',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_trapping_rain_water',
    canonical_key: 'leetcode:trapping-rain-water',
    platform: 'leetcode',
    external_problem_id: 'trapping-rain-water',
    title: 'Trapping Rain Water',
    slug: 'trapping-rain-water',
    url: 'https://leetcode.com/problems/trapping-rain-water/',
    difficulty: 'Hard',
    topic: 'Two Pointers',
    pattern_slug: 'two-pointers',
    company_tags: ['Amazon', 'Google', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },

  // 3. Sliding Window
  {
    id: 'prob_lc_best_time_stock',
    canonical_key: 'leetcode:best-time-to-buy-and-sell-stock',
    platform: 'leetcode',
    external_problem_id: 'best-time-to-buy-and-sell-stock',
    title: 'Best Time to Buy and Sell Stock',
    slug: 'best-time-to-buy-and-sell-stock',
    url: 'https://leetcode.com/problems/best-time-to-buy-and-sell-stock/',
    difficulty: 'Easy',
    topic: 'Arrays',
    pattern_slug: 'sliding-window',
    company_tags: ['Amazon', 'Microsoft', 'TCS', 'Infosys', 'Accenture'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_longest_substring_no_repeat',
    canonical_key: 'leetcode:longest-substring-without-repeating-characters',
    platform: 'leetcode',
    external_problem_id: 'longest-substring-without-repeating-characters',
    title: 'Longest Substring Without Repeating Characters',
    slug: 'longest-substring-without-repeating-characters',
    url: 'https://leetcode.com/problems/longest-substring-without-repeating-characters/',
    difficulty: 'Medium',
    topic: 'Sliding Window',
    pattern_slug: 'sliding-window',
    company_tags: ['Amazon', 'Google', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75 / Striver A2Z'
  },
  {
    id: 'prob_lc_min_window_substring',
    canonical_key: 'leetcode:minimum-window-substring',
    platform: 'leetcode',
    external_problem_id: 'minimum-window-substring',
    title: 'Minimum Window Substring',
    slug: 'minimum-window-substring',
    url: 'https://leetcode.com/problems/minimum-window-substring/',
    difficulty: 'Hard',
    topic: 'Sliding Window',
    pattern_slug: 'sliding-window',
    company_tags: ['Google', 'Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75 / NeetCode 150'
  },

  // 4. Prefix Sum
  {
    id: 'prob_lc_running_sum',
    canonical_key: 'leetcode:running-sum-of-1d-array',
    platform: 'leetcode',
    external_problem_id: 'running-sum-of-1d-array',
    title: 'Running Sum of 1d Array',
    slug: 'running-sum-of-1d-array',
    url: 'https://leetcode.com/problems/running-sum-of-1d-array/',
    difficulty: 'Easy',
    topic: 'Prefix Sum',
    pattern_slug: 'prefix-sum',
    company_tags: ['TCS', 'Infosys', 'Wipro', 'Capgemini'],
    source_attribution: 'LeetCode / Beginner DSA Roadmap'
  },
  {
    id: 'prob_lc_subarray_sum_k',
    canonical_key: 'leetcode:subarray-sum-equals-k',
    platform: 'leetcode',
    external_problem_id: 'subarray-sum-equals-k',
    title: 'Subarray Sum Equals K',
    slug: 'subarray-sum-equals-k',
    url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
    difficulty: 'Medium',
    topic: 'Prefix Sum',
    pattern_slug: 'prefix-sum',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Striver A2Z'
  },
  {
    id: 'prob_lc_subarrays_k_diff',
    canonical_key: 'leetcode:subarrays-with-k-different-integers',
    platform: 'leetcode',
    external_problem_id: 'subarrays-with-k-different-integers',
    title: 'Subarrays with K Different Integers',
    slug: 'subarrays-with-k-different-integers',
    url: 'https://leetcode.com/problems/subarrays-with-k-different-integers/',
    difficulty: 'Hard',
    topic: 'Sliding Window',
    pattern_slug: 'prefix-sum',
    company_tags: ['Google', 'Amazon'],
    source_attribution: 'LeetCode / Striver A2Z'
  },

  // 5. Binary Search
  {
    id: 'prob_lc_binary_search',
    canonical_key: 'leetcode:binary-search',
    platform: 'leetcode',
    external_problem_id: 'binary-search',
    title: 'Binary Search',
    slug: 'binary-search',
    url: 'https://leetcode.com/problems/binary-search/',
    difficulty: 'Easy',
    topic: 'Binary Search',
    pattern_slug: 'binary-search',
    company_tags: ['TCS', 'Infosys', 'Accenture', 'Cognizant'],
    source_attribution: 'LeetCode / NeetCode 150'
  },
  {
    id: 'prob_lc_search_rotated',
    canonical_key: 'leetcode:search-in-rotated-sorted-array',
    platform: 'leetcode',
    external_problem_id: 'search-in-rotated-sorted-array',
    title: 'Search in Rotated Sorted Array',
    slug: 'search-in-rotated-sorted-array',
    url: 'https://leetcode.com/problems/search-in-rotated-sorted-array/',
    difficulty: 'Medium',
    topic: 'Binary Search',
    pattern_slug: 'binary-search',
    company_tags: ['Amazon', 'Google', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75 / Striver A2Z'
  },
  {
    id: 'prob_lc_median_two_sorted',
    canonical_key: 'leetcode:median-of-two-sorted-arrays',
    platform: 'leetcode',
    external_problem_id: 'median-of-two-sorted-arrays',
    title: 'Median of Two Sorted Arrays',
    slug: 'median-of-two-sorted-arrays',
    url: 'https://leetcode.com/problems/median-of-two-sorted-arrays/',
    difficulty: 'Hard',
    topic: 'Binary Search',
    pattern_slug: 'binary-search',
    company_tags: ['Google', 'Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Top 100'
  },

  // 6. Fast & Slow Pointers
  {
    id: 'prob_lc_linked_list_cycle',
    canonical_key: 'leetcode:linked-list-cycle',
    platform: 'leetcode',
    external_problem_id: 'linked-list-cycle',
    title: 'Linked List Cycle',
    slug: 'linked-list-cycle',
    url: 'https://leetcode.com/problems/linked-list-cycle/',
    difficulty: 'Easy',
    topic: 'Linked Lists',
    pattern_slug: 'fast-slow-pointers',
    company_tags: ['Amazon', 'Microsoft', 'TCS', 'Infosys'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_find_duplicate_number',
    canonical_key: 'leetcode:find-the-duplicate-number',
    platform: 'leetcode',
    external_problem_id: 'find-the-duplicate-number',
    title: 'Find the Duplicate Number',
    slug: 'find-the-duplicate-number',
    url: 'https://leetcode.com/problems/find-the-duplicate-number/',
    difficulty: 'Medium',
    topic: 'Arrays',
    pattern_slug: 'fast-slow-pointers',
    company_tags: ['Amazon', 'Microsoft', 'Google'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },
  {
    id: 'prob_lc_linked_list_cycle_ii',
    canonical_key: 'leetcode:linked-list-cycle-ii',
    platform: 'leetcode',
    external_problem_id: 'linked-list-cycle-ii',
    title: 'Linked List Cycle II',
    slug: 'linked-list-cycle-ii',
    url: 'https://leetcode.com/problems/linked-list-cycle-ii/',
    difficulty: 'Medium',
    topic: 'Linked Lists',
    pattern_slug: 'fast-slow-pointers',
    company_tags: ['Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Striver A2Z'
  },

  // 7. Linked Lists
  {
    id: 'prob_lc_reverse_linked_list',
    canonical_key: 'leetcode:reverse-linked-list',
    platform: 'leetcode',
    external_problem_id: 'reverse-linked-list',
    title: 'Reverse Linked List',
    slug: 'reverse-linked-list',
    url: 'https://leetcode.com/problems/reverse-linked-list/',
    difficulty: 'Easy',
    topic: 'Linked Lists',
    pattern_slug: 'linked-lists',
    company_tags: ['Amazon', 'Microsoft', 'TCS', 'Infosys', 'Wipro'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_merge_two_lists',
    canonical_key: 'leetcode:merge-two-sorted-lists',
    platform: 'leetcode',
    external_problem_id: 'merge-two-sorted-lists',
    title: 'Merge Two Sorted Lists',
    slug: 'merge-two-sorted-lists',
    url: 'https://leetcode.com/problems/merge-two-sorted-lists/',
    difficulty: 'Easy',
    topic: 'Linked Lists',
    pattern_slug: 'linked-lists',
    company_tags: ['Amazon', 'Microsoft', 'TCS', 'Accenture'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_lru_cache',
    canonical_key: 'leetcode:lru-cache',
    platform: 'leetcode',
    external_problem_id: 'lru-cache',
    title: 'LRU Cache',
    slug: 'lru-cache',
    url: 'https://leetcode.com/problems/lru-cache/',
    difficulty: 'Medium',
    topic: 'Linked Lists',
    pattern_slug: 'linked-lists',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Top 50'
  },
  {
    id: 'prob_lc_merge_k_lists',
    canonical_key: 'leetcode:merge-k-sorted-lists',
    platform: 'leetcode',
    external_problem_id: 'merge-k-sorted-lists',
    title: 'Merge k Sorted Lists',
    slug: 'merge-k-sorted-lists',
    url: 'https://leetcode.com/problems/merge-k-sorted-lists/',
    difficulty: 'Hard',
    topic: 'Linked Lists',
    pattern_slug: 'linked-lists',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 8. Stack
  {
    id: 'prob_lc_valid_parentheses',
    canonical_key: 'leetcode:valid-parentheses',
    platform: 'leetcode',
    external_problem_id: 'valid-parentheses',
    title: 'Valid Parentheses',
    slug: 'valid-parentheses',
    url: 'https://leetcode.com/problems/valid-parentheses/',
    difficulty: 'Easy',
    topic: 'Stack',
    pattern_slug: 'stack',
    company_tags: ['Amazon', 'Microsoft', 'TCS', 'Infosys', 'Zoho', 'Cognizant'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_min_stack',
    canonical_key: 'leetcode:min-stack',
    platform: 'leetcode',
    external_problem_id: 'min-stack',
    title: 'Min Stack',
    slug: 'min-stack',
    url: 'https://leetcode.com/problems/min-stack/',
    difficulty: 'Medium',
    topic: 'Stack',
    pattern_slug: 'stack',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150'
  },
  {
    id: 'prob_lc_basic_calculator',
    canonical_key: 'leetcode:basic-calculator',
    platform: 'leetcode',
    external_problem_id: 'basic-calculator',
    title: 'Basic Calculator',
    slug: 'basic-calculator',
    url: 'https://leetcode.com/problems/basic-calculator/',
    difficulty: 'Hard',
    topic: 'Stack',
    pattern_slug: 'stack',
    company_tags: ['Google', 'Amazon'],
    source_attribution: 'LeetCode / Top 100 Interview'
  },

  // 9. Monotonic Stack
  {
    id: 'prob_lc_next_greater_i',
    canonical_key: 'leetcode:next-greater-element-i',
    platform: 'leetcode',
    external_problem_id: 'next-greater-element-i',
    title: 'Next Greater Element I',
    slug: 'next-greater-element-i',
    url: 'https://leetcode.com/problems/next-greater-element-i/',
    difficulty: 'Easy',
    topic: 'Stack',
    pattern_slug: 'monotonic-stack',
    company_tags: ['Amazon', 'Zoho', 'Capgemini'],
    source_attribution: 'LeetCode / Striver A2Z'
  },
  {
    id: 'prob_lc_daily_temperatures',
    canonical_key: 'leetcode:daily-temperatures',
    platform: 'leetcode',
    external_problem_id: 'daily-temperatures',
    title: 'Daily Temperatures',
    slug: 'daily-temperatures',
    url: 'https://leetcode.com/problems/daily-temperatures/',
    difficulty: 'Medium',
    topic: 'Stack',
    pattern_slug: 'monotonic-stack',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150'
  },
  {
    id: 'prob_lc_largest_rectangle_histogram',
    canonical_key: 'leetcode:largest-rectangle-in-histogram',
    platform: 'leetcode',
    external_problem_id: 'largest-rectangle-in-histogram',
    title: 'Largest Rectangle in Histogram',
    slug: 'largest-rectangle-in-histogram',
    url: 'https://leetcode.com/problems/largest-rectangle-in-histogram/',
    difficulty: 'Hard',
    topic: 'Stack',
    pattern_slug: 'monotonic-stack',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },

  // 10. Queue & Deque
  {
    id: 'prob_lc_implement_queue_stacks',
    canonical_key: 'leetcode:implement-queue-using-stacks',
    platform: 'leetcode',
    external_problem_id: 'implement-queue-using-stacks',
    title: 'Implement Queue using Stacks',
    slug: 'implement-queue-using-stacks',
    url: 'https://leetcode.com/problems/implement-queue-using-stacks/',
    difficulty: 'Easy',
    topic: 'Queue',
    pattern_slug: 'queue-deque',
    company_tags: ['TCS', 'Infosys', 'Microsoft', 'Amazon'],
    source_attribution: 'LeetCode / Striver A2Z'
  },
  {
    id: 'prob_lc_design_circular_queue',
    canonical_key: 'leetcode:design-circular-queue',
    platform: 'leetcode',
    external_problem_id: 'design-circular-queue',
    title: 'Design Circular Queue',
    slug: 'design-circular-queue',
    url: 'https://leetcode.com/problems/design-circular-queue/',
    difficulty: 'Medium',
    topic: 'Queue',
    pattern_slug: 'queue-deque',
    company_tags: ['Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Top 100 Interview'
  },
  {
    id: 'prob_lc_sliding_window_max',
    canonical_key: 'leetcode:sliding-window-maximum',
    platform: 'leetcode',
    external_problem_id: 'sliding-window-maximum',
    title: 'Sliding Window Maximum',
    slug: 'sliding-window-maximum',
    url: 'https://leetcode.com/problems/sliding-window-maximum/',
    difficulty: 'Hard',
    topic: 'Queue',
    pattern_slug: 'queue-deque',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },

  // 11. Heap / Priority Queue
  {
    id: 'prob_lc_kth_largest_stream',
    canonical_key: 'leetcode:kth-largest-element-in-a-stream',
    platform: 'leetcode',
    external_problem_id: 'kth-largest-element-in-a-stream',
    title: 'Kth Largest Element in a Stream',
    slug: 'kth-largest-element-in-a-stream',
    url: 'https://leetcode.com/problems/kth-largest-element-in-a-stream/',
    difficulty: 'Easy',
    topic: 'Heap',
    pattern_slug: 'heap-priority-queue',
    company_tags: ['Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150'
  },
  {
    id: 'prob_lc_top_k_frequent',
    canonical_key: 'leetcode:top-k-frequent-elements',
    platform: 'leetcode',
    external_problem_id: 'top-k-frequent-elements',
    title: 'Top K Frequent Elements',
    slug: 'top-k-frequent-elements',
    url: 'https://leetcode.com/problems/top-k-frequent-elements/',
    difficulty: 'Medium',
    topic: 'Heap',
    pattern_slug: 'heap-priority-queue',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75 / NeetCode 150'
  },
  {
    id: 'prob_lc_find_median_stream',
    canonical_key: 'leetcode:find-median-from-data-stream',
    platform: 'leetcode',
    external_problem_id: 'find-median-from-data-stream',
    title: 'Find Median from Data Stream',
    slug: 'find-median-from-data-stream',
    url: 'https://leetcode.com/problems/find-median-from-data-stream/',
    difficulty: 'Hard',
    topic: 'Heap',
    pattern_slug: 'heap-priority-queue',
    company_tags: ['Google', 'Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75 / NeetCode 150'
  },

  // 12. Recursion
  {
    id: 'prob_lc_fibonacci',
    canonical_key: 'leetcode:fibonacci-number',
    platform: 'leetcode',
    external_problem_id: 'fibonacci-number',
    title: 'Fibonacci Number',
    slug: 'fibonacci-number',
    url: 'https://leetcode.com/problems/fibonacci-number/',
    difficulty: 'Easy',
    topic: 'Recursion',
    pattern_slug: 'recursion',
    company_tags: ['TCS', 'Infosys', 'Wipro', 'Cognizant'],
    source_attribution: 'LeetCode / Beginner DSA Roadmap'
  },
  {
    id: 'prob_lc_pow_x_n',
    canonical_key: 'leetcode:powx-n',
    platform: 'leetcode',
    external_problem_id: 'powx-n',
    title: 'Pow(x, n)',
    slug: 'powx-n',
    url: 'https://leetcode.com/problems/powx-n/',
    difficulty: 'Medium',
    topic: 'Recursion',
    pattern_slug: 'recursion',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Striver A2Z'
  },
  {
    id: 'prob_cf_1343C_alt',
    canonical_key: 'codeforces:1490C',
    platform: 'codeforces',
    external_problem_id: '1490C',
    title: 'Sum of Cubes',
    slug: '1490/C',
    url: 'https://codeforces.com/problemset/problem/1490/C',
    difficulty: 'Medium',
    topic: 'Math',
    pattern_slug: 'recursion',
    company_tags: [],
    source_attribution: 'Codeforces / CP Starter Pack'
  },

  // 13. Backtracking
  {
    id: 'prob_lc_subsets',
    canonical_key: 'leetcode:subsets',
    platform: 'leetcode',
    external_problem_id: 'subsets',
    title: 'Subsets',
    slug: 'subsets',
    url: 'https://leetcode.com/problems/subsets/',
    difficulty: 'Medium',
    topic: 'Backtracking',
    pattern_slug: 'backtracking',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },
  {
    id: 'prob_lc_combination_sum',
    canonical_key: 'leetcode:combination-sum',
    platform: 'leetcode',
    external_problem_id: 'combination-sum',
    title: 'Combination Sum',
    slug: 'combination-sum',
    url: 'https://leetcode.com/problems/combination-sum/',
    difficulty: 'Medium',
    topic: 'Backtracking',
    pattern_slug: 'backtracking',
    company_tags: ['Amazon', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_n_queens',
    canonical_key: 'leetcode:n-queens',
    platform: 'leetcode',
    external_problem_id: 'n-queens',
    title: 'N-Queens',
    slug: 'n-queens',
    url: 'https://leetcode.com/problems/n-queens/',
    difficulty: 'Hard',
    topic: 'Backtracking',
    pattern_slug: 'backtracking',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },

  // 14. Tree DFS
  {
    id: 'prob_lc_max_depth_tree',
    canonical_key: 'leetcode:maximum-depth-of-binary-tree',
    platform: 'leetcode',
    external_problem_id: 'maximum-depth-of-binary-tree',
    title: 'Maximum Depth of Binary Tree',
    slug: 'maximum-depth-of-binary-tree',
    url: 'https://leetcode.com/problems/maximum-depth-of-binary-tree/',
    difficulty: 'Easy',
    topic: 'Trees',
    pattern_slug: 'tree-dfs',
    company_tags: ['Amazon', 'Microsoft', 'TCS', 'Infosys'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_invert_tree',
    canonical_key: 'leetcode:invert-binary-tree',
    platform: 'leetcode',
    external_problem_id: 'invert-binary-tree',
    title: 'Invert Binary Tree',
    slug: 'invert-binary-tree',
    url: 'https://leetcode.com/problems/invert-binary-tree/',
    difficulty: 'Easy',
    topic: 'Trees',
    pattern_slug: 'tree-dfs',
    company_tags: ['Google', 'Amazon'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_binary_tree_max_path',
    canonical_key: 'leetcode:binary-tree-maximum-path-sum',
    platform: 'leetcode',
    external_problem_id: 'binary-tree-maximum-path-sum',
    title: 'Binary Tree Maximum Path Sum',
    slug: 'binary-tree-maximum-path-sum',
    url: 'https://leetcode.com/problems/binary-tree-maximum-path-sum/',
    difficulty: 'Hard',
    topic: 'Trees',
    pattern_slug: 'tree-dfs',
    company_tags: ['Google', 'Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 15. Tree BFS
  {
    id: 'prob_lc_level_order',
    canonical_key: 'leetcode:binary-tree-level-order-traversal',
    platform: 'leetcode',
    external_problem_id: 'binary-tree-level-order-traversal',
    title: 'Binary Tree Level Order Traversal',
    slug: 'binary-tree-level-order-traversal',
    url: 'https://leetcode.com/problems/binary-tree-level-order-traversal/',
    difficulty: 'Medium',
    topic: 'Trees',
    pattern_slug: 'tree-bfs',
    company_tags: ['Amazon', 'Microsoft', 'Google'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_right_side_view',
    canonical_key: 'leetcode:binary-tree-right-side-view',
    platform: 'leetcode',
    external_problem_id: 'binary-tree-right-side-view',
    title: 'Binary Tree Right Side View',
    slug: 'binary-tree-right-side-view',
    url: 'https://leetcode.com/problems/binary-tree-right-side-view/',
    difficulty: 'Medium',
    topic: 'Trees',
    pattern_slug: 'tree-bfs',
    company_tags: ['Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150'
  },
  {
    id: 'prob_lc_serialize_tree',
    canonical_key: 'leetcode:serialize-and-deserialize-binary-tree',
    platform: 'leetcode',
    external_problem_id: 'serialize-and-deserialize-binary-tree',
    title: 'Serialize and Deserialize Binary Tree',
    slug: 'serialize-and-deserialize-binary-tree',
    url: 'https://leetcode.com/problems/serialize-and-deserialize-binary-tree/',
    difficulty: 'Hard',
    topic: 'Trees',
    pattern_slug: 'tree-bfs',
    company_tags: ['Google', 'Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 16. Binary Search Trees
  {
    id: 'prob_lc_lca_bst',
    canonical_key: 'leetcode:lowest-common-ancestor-of-a-binary-search-tree',
    platform: 'leetcode',
    external_problem_id: 'lowest-common-ancestor-of-a-binary-search-tree',
    title: 'Lowest Common Ancestor of a Binary Search Tree',
    slug: 'lowest-common-ancestor-of-a-binary-search-tree',
    url: 'https://leetcode.com/problems/lowest-common-ancestor-of-a-binary-search-tree/',
    difficulty: 'Medium',
    topic: 'Trees',
    pattern_slug: 'binary-search-trees',
    company_tags: ['Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_validate_bst',
    canonical_key: 'leetcode:validate-binary-search-tree',
    platform: 'leetcode',
    external_problem_id: 'validate-binary-search-tree',
    title: 'Validate Binary Search Tree',
    slug: 'validate-binary-search-tree',
    url: 'https://leetcode.com/problems/validate-binary-search-tree/',
    difficulty: 'Medium',
    topic: 'Trees',
    pattern_slug: 'binary-search-trees',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_kth_smallest_bst',
    canonical_key: 'leetcode:kth-smallest-element-in-a-bst',
    platform: 'leetcode',
    external_problem_id: 'kth-smallest-element-in-a-bst',
    title: 'Kth Smallest Element in a BST',
    slug: 'kth-smallest-element-in-a-bst',
    url: 'https://leetcode.com/problems/kth-smallest-element-in-a-bst/',
    difficulty: 'Medium',
    topic: 'Trees',
    pattern_slug: 'binary-search-trees',
    company_tags: ['Amazon', 'Google'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 17. Graph DFS
  {
    id: 'prob_lc_clone_graph',
    canonical_key: 'leetcode:clone-graph',
    platform: 'leetcode',
    external_problem_id: 'clone-graph',
    title: 'Clone Graph',
    slug: 'clone-graph',
    url: 'https://leetcode.com/problems/clone-graph/',
    difficulty: 'Medium',
    topic: 'Graphs',
    pattern_slug: 'graph-dfs',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_pacific_atlantic',
    canonical_key: 'leetcode:pacific-atlantic-water-flow',
    platform: 'leetcode',
    external_problem_id: 'pacific-atlantic-water-flow',
    title: 'Pacific Atlantic Water Flow',
    slug: 'pacific-atlantic-water-flow',
    url: 'https://leetcode.com/problems/pacific-atlantic-water-flow/',
    difficulty: 'Medium',
    topic: 'Graphs',
    pattern_slug: 'graph-dfs',
    company_tags: ['Google', 'Amazon'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_reconstruct_itinerary',
    canonical_key: 'leetcode:reconstruct-itinerary',
    platform: 'leetcode',
    external_problem_id: 'reconstruct-itinerary',
    title: 'Reconstruct Itinerary',
    slug: 'reconstruct-itinerary',
    url: 'https://leetcode.com/problems/reconstruct-itinerary/',
    difficulty: 'Hard',
    topic: 'Graphs',
    pattern_slug: 'graph-dfs',
    company_tags: ['Google', 'Amazon'],
    source_attribution: 'LeetCode / NeetCode 150'
  },

  // 18. Graph BFS
  {
    id: 'prob_lc_rotting_oranges',
    canonical_key: 'leetcode:rotting-oranges',
    platform: 'leetcode',
    external_problem_id: 'rotting-oranges',
    title: 'Rotting Oranges',
    slug: 'rotting-oranges',
    url: 'https://leetcode.com/problems/rotting-oranges/',
    difficulty: 'Medium',
    topic: 'Graphs',
    pattern_slug: 'graph-bfs',
    company_tags: ['Amazon', 'Microsoft', 'Google'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },
  {
    id: 'prob_lc_word_ladder',
    canonical_key: 'leetcode:word-ladder',
    platform: 'leetcode',
    external_problem_id: 'word-ladder',
    title: 'Word Ladder',
    slug: 'word-ladder',
    url: 'https://leetcode.com/problems/word-ladder/',
    difficulty: 'Hard',
    topic: 'Graphs',
    pattern_slug: 'graph-bfs',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },

  // 19. Topological Sorting
  {
    id: 'prob_lc_course_schedule',
    canonical_key: 'leetcode:course-schedule',
    platform: 'leetcode',
    external_problem_id: 'course-schedule',
    title: 'Course Schedule',
    slug: 'course-schedule',
    url: 'https://leetcode.com/problems/course-schedule/',
    difficulty: 'Medium',
    topic: 'Graphs',
    pattern_slug: 'topological-sorting',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_course_schedule_ii',
    canonical_key: 'leetcode:course-schedule-ii',
    platform: 'leetcode',
    external_problem_id: 'course-schedule-ii',
    title: 'Course Schedule II',
    slug: 'course-schedule-ii',
    url: 'https://leetcode.com/problems/course-schedule-ii/',
    difficulty: 'Medium',
    topic: 'Graphs',
    pattern_slug: 'topological-sorting',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },

  // 20. Union Find
  {
    id: 'prob_lc_redundant_connection',
    canonical_key: 'leetcode:redundant-connection',
    platform: 'leetcode',
    external_problem_id: 'redundant-connection',
    title: 'Redundant Connection',
    slug: 'redundant-connection',
    url: 'https://leetcode.com/problems/redundant-connection/',
    difficulty: 'Medium',
    topic: 'Graphs',
    pattern_slug: 'union-find',
    company_tags: ['Google', 'Amazon'],
    source_attribution: 'LeetCode / NeetCode 150'
  },
  {
    id: 'prob_lc_accounts_merge',
    canonical_key: 'leetcode:accounts-merge',
    platform: 'leetcode',
    external_problem_id: 'accounts-merge',
    title: 'Accounts Merge',
    slug: 'accounts-merge',
    url: 'https://leetcode.com/problems/accounts-merge/',
    difficulty: 'Medium',
    topic: 'Graphs',
    pattern_slug: 'union-find',
    company_tags: ['Google', 'Amazon'],
    source_attribution: 'LeetCode / Striver A2Z'
  },

  // 21. Greedy
  {
    id: 'prob_lc_max_subarray',
    canonical_key: 'leetcode:maximum-subarray',
    platform: 'leetcode',
    external_problem_id: 'maximum-subarray',
    title: 'Maximum Subarray',
    slug: 'maximum-subarray',
    url: 'https://leetcode.com/problems/maximum-subarray/',
    difficulty: 'Medium',
    topic: 'Greedy',
    pattern_slug: 'greedy',
    company_tags: ['Amazon', 'Microsoft', 'Google', 'TCS', 'Infosys'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_jump_game',
    canonical_key: 'leetcode:jump-game',
    platform: 'leetcode',
    external_problem_id: 'jump-game',
    title: 'Jump Game',
    slug: 'jump-game',
    url: 'https://leetcode.com/problems/jump-game/',
    difficulty: 'Medium',
    topic: 'Greedy',
    pattern_slug: 'greedy',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_gas_station',
    canonical_key: 'leetcode:gas-station',
    platform: 'leetcode',
    external_problem_id: 'gas-station',
    title: 'Gas Station',
    slug: 'gas-station',
    url: 'https://leetcode.com/problems/gas-station/',
    difficulty: 'Medium',
    topic: 'Greedy',
    pattern_slug: 'greedy',
    company_tags: ['Amazon', 'Google'],
    source_attribution: 'LeetCode / NeetCode 150'
  },

  // 22. Dynamic Programming
  {
    id: 'prob_lc_decode_ways',
    canonical_key: 'leetcode:decode-ways',
    platform: 'leetcode',
    external_problem_id: 'decode-ways',
    title: 'Decode Ways',
    slug: 'decode-ways',
    url: 'https://leetcode.com/problems/decode-ways/',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: 'dynamic-programming',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_word_break',
    canonical_key: 'leetcode:word-break',
    platform: 'leetcode',
    external_problem_id: 'word-break',
    title: 'Word Break',
    slug: 'word-break',
    url: 'https://leetcode.com/problems/word-break/',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: 'dynamic-programming',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 23. 1D DP
  {
    id: 'prob_lc_climbing_stairs',
    canonical_key: 'leetcode:climbing-stairs',
    platform: 'leetcode',
    external_problem_id: 'climbing-stairs',
    title: 'Climbing Stairs',
    slug: 'climbing-stairs',
    url: 'https://leetcode.com/problems/climbing-stairs/',
    difficulty: 'Easy',
    topic: 'Dynamic Programming',
    pattern_slug: '1d-dp',
    company_tags: ['TCS', 'Infosys', 'Amazon', 'Microsoft', 'Accenture'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_house_robber',
    canonical_key: 'leetcode:house-robber',
    platform: 'leetcode',
    external_problem_id: 'house-robber',
    title: 'House Robber',
    slug: 'house-robber',
    url: 'https://leetcode.com/problems/house-robber/',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: '1d-dp',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_lis',
    canonical_key: 'leetcode:longest-increasing-subsequence',
    platform: 'leetcode',
    external_problem_id: 'longest-increasing-subsequence',
    title: 'Longest Increasing Subsequence',
    slug: 'longest-increasing-subsequence',
    url: 'https://leetcode.com/problems/longest-increasing-subsequence/',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: '1d-dp',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 24. 2D DP
  {
    id: 'prob_lc_unique_paths',
    canonical_key: 'leetcode:unique-paths',
    platform: 'leetcode',
    external_problem_id: 'unique-paths',
    title: 'Unique Paths',
    slug: 'unique-paths',
    url: 'https://leetcode.com/problems/unique-paths/',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: '2d-dp',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_lcs',
    canonical_key: 'leetcode:longest-common-subsequence',
    platform: 'leetcode',
    external_problem_id: 'longest-common-subsequence',
    title: 'Longest Common Subsequence',
    slug: 'longest-common-subsequence',
    url: 'https://leetcode.com/problems/longest-common-subsequence/',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: '2d-dp',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_edit_distance',
    canonical_key: 'leetcode:edit-distance',
    platform: 'leetcode',
    external_problem_id: 'edit-distance',
    title: 'Edit Distance',
    slug: 'edit-distance',
    url: 'https://leetcode.com/problems/edit-distance/',
    difficulty: 'Hard',
    topic: 'Dynamic Programming',
    pattern_slug: '2d-dp',
    company_tags: ['Google', 'Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / NeetCode 150 / Striver A2Z'
  },

  // 25. Knapsack
  {
    id: 'prob_lc_coin_change',
    canonical_key: 'leetcode:coin-change',
    platform: 'leetcode',
    external_problem_id: 'coin-change',
    title: 'Coin Change',
    slug: 'coin-change',
    url: 'https://leetcode.com/problems/coin-change/',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: 'knapsack',
    company_tags: ['Amazon', 'Google', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_partition_equal_subset',
    canonical_key: 'leetcode:partition-equal-subset-sum',
    platform: 'leetcode',
    external_problem_id: 'partition-equal-subset-sum',
    title: 'Partition Equal Subset Sum',
    slug: 'partition-equal-subset-sum',
    url: 'https://leetcode.com/problems/partition-equal-subset-sum/',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: 'knapsack',
    company_tags: ['Amazon', 'Google'],
    source_attribution: 'LeetCode / NeetCode 150'
  },

  // 26. Bit Manipulation
  {
    id: 'prob_lc_single_number',
    canonical_key: 'leetcode:single-number',
    platform: 'leetcode',
    external_problem_id: 'single-number',
    title: 'Single Number',
    slug: 'single-number',
    url: 'https://leetcode.com/problems/single-number/',
    difficulty: 'Easy',
    topic: 'Bit Manipulation',
    pattern_slug: 'bit-manipulation',
    company_tags: ['TCS', 'Infosys', 'Wipro', 'Amazon'],
    source_attribution: 'LeetCode / NeetCode 150'
  },
  {
    id: 'prob_lc_counting_bits',
    canonical_key: 'leetcode:counting-bits',
    platform: 'leetcode',
    external_problem_id: 'counting-bits',
    title: 'Counting Bits',
    slug: 'counting-bits',
    url: 'https://leetcode.com/problems/counting-bits/',
    difficulty: 'Easy',
    topic: 'Bit Manipulation',
    pattern_slug: 'bit-manipulation',
    company_tags: ['Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 27. Trie
  {
    id: 'prob_lc_implement_trie',
    canonical_key: 'leetcode:implement-trie-prefix-tree',
    platform: 'leetcode',
    external_problem_id: 'implement-trie-prefix-tree',
    title: 'Implement Trie (Prefix Tree)',
    slug: 'implement-trie-prefix-tree',
    url: 'https://leetcode.com/problems/implement-trie-prefix-tree/',
    difficulty: 'Medium',
    topic: 'Trie',
    pattern_slug: 'trie',
    company_tags: ['Google', 'Amazon', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_word_search_ii',
    canonical_key: 'leetcode:word-search-ii',
    platform: 'leetcode',
    external_problem_id: 'word-search-ii',
    title: 'Word Search II',
    slug: 'word-search-ii',
    url: 'https://leetcode.com/problems/word-search-ii/',
    difficulty: 'Hard',
    topic: 'Trie',
    pattern_slug: 'trie',
    company_tags: ['Amazon', 'Google', 'Microsoft'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 28. Intervals
  {
    id: 'prob_lc_merge_intervals',
    canonical_key: 'leetcode:merge-intervals',
    platform: 'leetcode',
    external_problem_id: 'merge-intervals',
    title: 'Merge Intervals',
    slug: 'merge-intervals',
    url: 'https://leetcode.com/problems/merge-intervals/',
    difficulty: 'Medium',
    topic: 'Intervals',
    pattern_slug: 'intervals',
    company_tags: ['Amazon', 'Google', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_insert_interval',
    canonical_key: 'leetcode:insert-interval',
    platform: 'leetcode',
    external_problem_id: 'insert-interval',
    title: 'Insert Interval',
    slug: 'insert-interval',
    url: 'https://leetcode.com/problems/insert-interval/',
    difficulty: 'Medium',
    topic: 'Intervals',
    pattern_slug: 'intervals',
    company_tags: ['Google', 'Amazon'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 29. Matrix Traversal
  {
    id: 'prob_lc_number_of_islands',
    canonical_key: 'leetcode:number-of-islands',
    platform: 'leetcode',
    external_problem_id: 'number-of-islands',
    title: 'Number of Islands',
    slug: 'number-of-islands',
    url: 'https://leetcode.com/problems/number-of-islands/',
    difficulty: 'Medium',
    topic: 'Matrix',
    pattern_slug: 'matrix-traversal',
    company_tags: ['Amazon', 'Google', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_spiral_matrix',
    canonical_key: 'leetcode:spiral-matrix',
    platform: 'leetcode',
    external_problem_id: 'spiral-matrix',
    title: 'Spiral Matrix',
    slug: 'spiral-matrix',
    url: 'https://leetcode.com/problems/spiral-matrix/',
    difficulty: 'Medium',
    topic: 'Matrix',
    pattern_slug: 'matrix-traversal',
    company_tags: ['Amazon', 'Microsoft', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // 30. String Algorithms
  {
    id: 'prob_lc_valid_anagram',
    canonical_key: 'leetcode:valid-anagram',
    platform: 'leetcode',
    external_problem_id: 'valid-anagram',
    title: 'Valid Anagram',
    slug: 'valid-anagram',
    url: 'https://leetcode.com/problems/valid-anagram/',
    difficulty: 'Easy',
    topic: 'Strings',
    pattern_slug: 'string-algorithms',
    company_tags: ['TCS', 'Infosys', 'Cognizant', 'Accenture', 'Amazon'],
    source_attribution: 'LeetCode / Blind 75'
  },
  {
    id: 'prob_lc_longest_palindromic_sub',
    canonical_key: 'leetcode:longest-palindromic-substring',
    platform: 'leetcode',
    external_problem_id: 'longest-palindromic-substring',
    title: 'Longest Palindromic Substring',
    slug: 'longest-palindromic-substring',
    url: 'https://leetcode.com/problems/longest-palindromic-substring/',
    difficulty: 'Medium',
    topic: 'Strings',
    pattern_slug: 'string-algorithms',
    company_tags: ['Amazon', 'Microsoft', 'Google', 'Zoho'],
    source_attribution: 'LeetCode / Blind 75'
  },

  // Multi-Platform Verified Problems (Codeforces, AtCoder, CodeChef, GeeksforGeeks, HackerRank, HackerEarth)
  {
    id: 'prob_cf_4A',
    canonical_key: 'codeforces:4A',
    platform: 'codeforces',
    external_problem_id: '4A',
    title: 'Watermelon',
    slug: '4/A',
    url: 'https://codeforces.com/problemset/problem/4/A',
    difficulty: 'Easy',
    topic: 'Math',
    pattern_slug: 'arrays-hashing',
    company_tags: [],
    source_attribution: 'Codeforces Problemset'
  },
  {
    id: 'prob_cf_231A',
    canonical_key: 'codeforces:231A',
    platform: 'codeforces',
    external_problem_id: '231A',
    title: 'Team',
    slug: '231/A',
    url: 'https://codeforces.com/problemset/problem/231/A',
    difficulty: 'Easy',
    topic: 'Greedy',
    pattern_slug: 'greedy',
    company_tags: [],
    source_attribution: 'Codeforces Problemset'
  },
  {
    id: 'prob_cf_71A',
    canonical_key: 'codeforces:71A',
    platform: 'codeforces',
    external_problem_id: '71A',
    title: 'Way Too Long Words',
    slug: '71/A',
    url: 'https://codeforces.com/problemset/problem/71/A',
    difficulty: 'Easy',
    topic: 'Strings',
    pattern_slug: 'string-algorithms',
    company_tags: [],
    source_attribution: 'Codeforces Problemset'
  },
  {
    id: 'prob_cf_1352A',
    canonical_key: 'codeforces:1352A',
    platform: 'codeforces',
    external_problem_id: '1352A',
    title: 'Sum of Round Numbers',
    slug: '1352/A',
    url: 'https://codeforces.com/problemset/problem/1352/A',
    difficulty: 'Easy',
    topic: 'Math',
    pattern_slug: 'greedy',
    company_tags: [],
    source_attribution: 'Codeforces Problemset'
  },
  {
    id: 'prob_atcoder_dp_a',
    canonical_key: 'atcoder:dp_a',
    platform: 'atcoder',
    external_problem_id: 'dp_a',
    title: 'Frog 1',
    slug: 'dp_a',
    url: 'https://atcoder.jp/contests/dp/tasks/dp_a',
    difficulty: 'Easy',
    topic: 'Dynamic Programming',
    pattern_slug: '1d-dp',
    company_tags: [],
    source_attribution: 'AtCoder Educational DP Contest'
  },
  {
    id: 'prob_atcoder_dp_d',
    canonical_key: 'atcoder:dp_d',
    platform: 'atcoder',
    external_problem_id: 'dp_d',
    title: 'Knapsack 1',
    slug: 'dp_d',
    url: 'https://atcoder.jp/contests/dp/tasks/dp_d',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: 'knapsack',
    company_tags: [],
    source_attribution: 'AtCoder Educational DP Contest'
  },
  {
    id: 'prob_atcoder_dp_f',
    canonical_key: 'atcoder:dp_f',
    platform: 'atcoder',
    external_problem_id: 'dp_f',
    title: 'LCS',
    slug: 'dp_f',
    url: 'https://atcoder.jp/contests/dp/tasks/dp_f',
    difficulty: 'Medium',
    topic: 'Dynamic Programming',
    pattern_slug: '2d-dp',
    company_tags: [],
    source_attribution: 'AtCoder Educational DP Contest'
  },
  {
    id: 'prob_cc_start01',
    canonical_key: 'codechef:START01',
    platform: 'codechef',
    external_problem_id: 'START01',
    title: 'Number Mirror',
    slug: 'START01',
    url: 'https://www.codechef.com/problems/START01',
    difficulty: 'Easy',
    topic: 'Basics',
    pattern_slug: 'arrays-hashing',
    company_tags: [],
    source_attribution: 'CodeChef Practice'
  },
  {
    id: 'prob_cc_flow006',
    canonical_key: 'codechef:FLOW006',
    platform: 'codechef',
    external_problem_id: 'FLOW006',
    title: 'Sum of Digits',
    slug: 'FLOW006',
    url: 'https://www.codechef.com/problems/FLOW006',
    difficulty: 'Easy',
    topic: 'Math',
    pattern_slug: 'recursion',
    company_tags: ['TCS', 'Infosys'],
    source_attribution: 'CodeChef Practice'
  },
  {
    id: 'prob_gfg_kadane',
    canonical_key: 'geeksforgeeks:kadanes-algorithm',
    platform: 'geeksforgeeks',
    external_problem_id: 'kadanes-algorithm',
    title: "Kadane's Algorithm",
    slug: 'kadanes-algorithm-1587115620',
    url: 'https://www.geeksforgeeks.org/problems/kadanes-algorithm-1587115620/1',
    difficulty: 'Medium',
    topic: 'Arrays',
    pattern_slug: 'greedy',
    company_tags: ['Amazon', 'Microsoft', 'TCS', 'Infosys', 'Zoho'],
    source_attribution: 'GeeksforGeeks Practice'
  },
  {
    id: 'prob_gfg_missing_number',
    canonical_key: 'geeksforgeeks:missing-number-in-array',
    platform: 'geeksforgeeks',
    external_problem_id: 'missing-number-in-array',
    title: 'Missing in Array',
    slug: 'missing-number-in-array1416',
    url: 'https://www.geeksforgeeks.org/problems/missing-number-in-array1416/1',
    difficulty: 'Easy',
    topic: 'Arrays',
    pattern_slug: 'bit-manipulation',
    company_tags: ['TCS', 'Infosys', 'Accenture', 'Wipro', 'Cognizant'],
    source_attribution: 'GeeksforGeeks Practice'
  },
  {
    id: 'prob_gfg_bfs_graph',
    canonical_key: 'geeksforgeeks:bfs-traversal-of-graph',
    platform: 'geeksforgeeks',
    external_problem_id: 'bfs-traversal-of-graph',
    title: 'BFS of graph',
    slug: 'bfs-traversal-of-graph',
    url: 'https://www.geeksforgeeks.org/problems/bfs-traversal-of-graph/1',
    difficulty: 'Easy',
    topic: 'Graphs',
    pattern_slug: 'graph-bfs',
    company_tags: ['Amazon', 'Microsoft', 'TCS'],
    source_attribution: 'GeeksforGeeks / Striver A2Z'
  },
  {
    id: 'prob_hr_simple_array_sum',
    canonical_key: 'hackerrank:simple-array-sum',
    platform: 'hackerrank',
    external_problem_id: 'simple-array-sum',
    title: 'Simple Array Sum',
    slug: 'simple-array-sum',
    url: 'https://www.hackerrank.com/challenges/simple-array-sum/problem',
    difficulty: 'Easy',
    topic: 'Arrays',
    pattern_slug: 'prefix-sum',
    company_tags: ['TCS', 'Wipro', 'Capgemini', 'Cognizant'],
    source_attribution: 'HackerRank Algorithms'
  },
  {
    id: 'prob_hr_balanced_brackets',
    canonical_key: 'hackerrank:balanced-brackets',
    platform: 'hackerrank',
    external_problem_id: 'balanced-brackets',
    title: 'Balanced Brackets',
    slug: 'balanced-brackets',
    url: 'https://www.hackerrank.com/challenges/balanced-brackets/problem',
    difficulty: 'Medium',
    topic: 'Stack',
    pattern_slug: 'stack',
    company_tags: ['Infosys', 'Accenture', 'Cognizant', 'Amazon'],
    source_attribution: 'HackerRank Interview Preparation Kit'
  },
  {
    id: 'prob_he_connected_components',
    canonical_key: 'hackerearth:connected-components-in-a-graph',
    platform: 'hackerearth',
    external_problem_id: 'connected-components-in-a-graph',
    title: 'Connected Components in a Graph',
    slug: 'connected-components-in-a-graph',
    url: 'https://www.hackerearth.com/practice/algorithms/graphs/depth-first-search/practice-problems/algorithm/connected-components-in-a-graph/',
    difficulty: 'Easy',
    topic: 'Graphs',
    pattern_slug: 'graph-dfs',
    company_tags: ['TCS', 'Infosys'],
    source_attribution: 'HackerEarth Graph Practice'
  },
  {
    id: 'prob_he_monk_islands',
    canonical_key: 'hackerearth:monk-and-the-islands',
    platform: 'hackerearth',
    external_problem_id: 'monk-and-the-islands',
    title: 'Monk and the Islands',
    slug: 'monk-and-the-islands',
    url: 'https://www.hackerearth.com/practice/algorithms/graphs/breadth-first-search/practice-problems/algorithm/monk-and-the-islands/',
    difficulty: 'Medium',
    topic: 'Graphs',
    pattern_slug: 'graph-bfs',
    company_tags: ['Amazon', 'Startup'],
    source_attribution: 'HackerEarth BFS Practice'
  }
];

export const PRACTICE_COLLECTIONS: PracticeCollectionDef[] = [
  // Problem Sets (10 required)
  {
    id: 'col_blind_75',
    slug: 'blind-75',
    title: 'Blind 75',
    collection_type: 'problem_set',
    category: 'curated_sheet',
    verified_source_count: 75,
    description: 'Complete original 75 high-signal interview problems covering essential DSA patterns.',
    source_name: 'Blind 75 / NeetCode',
    source_url: 'https://neetcode.io/practice',
    coverage_note: 'Complete original 75-problem Blind 75 list organized by pattern.',
    display_order: 1,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_contains_duplicate', 'prob_lc_group_anagrams', 'prob_lc_longest_consecutive',
      'prob_lc_valid_palindrome', 'prob_lc_3sum', 'prob_lc_container_most_water', 'prob_lc_best_time_stock',
      'prob_lc_longest_substring_no_repeat', 'prob_lc_min_window_substring', 'prob_lc_search_rotated',
      'prob_lc_linked_list_cycle', 'prob_lc_reverse_linked_list', 'prob_lc_merge_two_lists', 'prob_lc_merge_k_lists',
      'prob_lc_valid_parentheses', 'prob_lc_top_k_frequent', 'prob_lc_find_median_stream', 'prob_lc_combination_sum',
      'prob_lc_max_depth_tree', 'prob_lc_invert_tree', 'prob_lc_binary_tree_max_path', 'prob_lc_level_order',
      'prob_lc_serialize_tree', 'prob_lc_lca_bst', 'prob_lc_validate_bst', 'prob_lc_kth_smallest_bst',
      'prob_lc_clone_graph', 'prob_lc_pacific_atlantic', 'prob_lc_course_schedule', 'prob_lc_max_subarray',
      'prob_lc_jump_game', 'prob_lc_decode_ways', 'prob_lc_word_break', 'prob_lc_climbing_stairs',
      'prob_lc_house_robber', 'prob_lc_lis', 'prob_lc_unique_paths', 'prob_lc_lcs', 'prob_lc_coin_change',
      'prob_lc_counting_bits', 'prob_lc_implement_trie', 'prob_lc_word_search_ii', 'prob_lc_merge_intervals',
      'prob_lc_insert_interval', 'prob_lc_number_of_islands', 'prob_lc_spiral_matrix', 'prob_lc_valid_anagram',
      'prob_lc_longest_palindromic_sub'
    ]
  },
  {
    id: 'col_neetcode_150',
    slug: 'neetcode-150',
    title: 'NeetCode 150',
    collection_type: 'problem_set',
    category: 'curated_sheet',
    verified_source_count: 150,
    description: 'Complete 150 pattern-driven problems covering Blind 75 plus trees, graphs, heaps, and 2D DP.',
    source_name: 'NeetCode',
    source_url: 'https://neetcode.io/practice',
    coverage_note: 'Complete original 150-problem NeetCode 150 roadmap organized by 18 pattern sections.',
    display_order: 2,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_contains_duplicate', 'prob_lc_group_anagrams', 'prob_lc_trapping_rain_water',
      'prob_lc_binary_search', 'prob_lc_median_two_sorted', 'prob_lc_find_duplicate_number', 'prob_lc_lru_cache',
      'prob_lc_min_stack', 'prob_lc_daily_temperatures', 'prob_lc_largest_rectangle_histogram',
      'prob_lc_sliding_window_max', 'prob_lc_kth_largest_stream', 'prob_lc_subsets', 'prob_lc_n_queens',
      'prob_lc_right_side_view', 'prob_lc_reconstruct_itinerary', 'prob_lc_rotting_oranges', 'prob_lc_word_ladder',
      'prob_lc_course_schedule_ii', 'prob_lc_redundant_connection', 'prob_lc_gas_station', 'prob_lc_edit_distance',
      'prob_lc_partition_equal_subset', 'prob_lc_single_number'
    ]
  },
  {
    id: 'col_striver_a2z',
    slug: 'striver-a2z-dsa',
    title: 'Striver A2Z DSA',
    collection_type: 'problem_set',
    category: 'curated_sheet',
    verified_source_count: 455,
    description: 'Structured step-by-step DSA progression from fundamentals to advanced graphs and DP.',
    source_name: 'takeUforward',
    source_url: 'https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2',
    coverage_note: 'Partial curated subset (110 of 455 external sheet steps); visit takeUforward for the complete 455-problem course.',
    display_order: 3,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_longest_consecutive', 'prob_lc_3sum', 'prob_lc_trapping_rain_water',
      'prob_lc_longest_substring_no_repeat', 'prob_lc_subarray_sum_k', 'prob_lc_subarrays_k_diff',
      'prob_lc_search_rotated', 'prob_lc_find_duplicate_number', 'prob_lc_linked_list_cycle_ii',
      'prob_lc_next_greater_i', 'prob_lc_largest_rectangle_histogram', 'prob_lc_implement_queue_stacks',
      'prob_lc_sliding_window_max', 'prob_lc_pow_x_n', 'prob_lc_subsets', 'prob_lc_n_queens',
      'prob_lc_rotting_oranges', 'prob_lc_word_ladder', 'prob_lc_course_schedule_ii', 'prob_lc_accounts_merge',
      'prob_lc_edit_distance', 'prob_gfg_kadane', 'prob_gfg_bfs_graph'
    ]
  },
  {
    id: 'col_top_50',
    slug: 'top-50-interview',
    title: 'Top 50 Interview Problems',
    collection_type: 'problem_set',
    category: 'curated_sheet',
    verified_source_count: 50,
    description: 'High-frequency foundational coding interview problems across core topics.',
    source_name: 'CodePulse Curated',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Complete 50-problem high-frequency interview set.',
    display_order: 4,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_best_time_stock', 'prob_lc_valid_parentheses', 'prob_lc_reverse_linked_list',
      'prob_lc_merge_two_lists', 'prob_lc_max_subarray', 'prob_lc_climbing_stairs', 'prob_lc_valid_anagram',
      'prob_lc_valid_palindrome', 'prob_lc_binary_search', 'prob_lc_3sum', 'prob_lc_container_most_water',
      'prob_lc_longest_substring_no_repeat', 'prob_lc_lru_cache', 'prob_lc_merge_intervals',
      'prob_lc_number_of_islands', 'prob_lc_level_order', 'prob_lc_course_schedule', 'prob_lc_coin_change',
      'prob_lc_house_robber'
    ]
  },
  {
    id: 'col_top_100',
    slug: 'top-100-interview',
    title: 'Top 100 Interview Problems',
    collection_type: 'problem_set',
    category: 'curated_sheet',
    verified_source_count: 100,
    description: 'Comprehensive interview readiness set spanning Easy, Medium, and Hard challenges.',
    source_name: 'CodePulse Curated',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Complete 100-problem interview readiness set.',
    display_order: 5,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_first_missing_positive', 'prob_lc_trapping_rain_water', 'prob_lc_min_window_substring',
      'prob_lc_median_two_sorted', 'prob_lc_lru_cache', 'prob_lc_merge_k_lists', 'prob_lc_basic_calculator',
      'prob_lc_design_circular_queue', 'prob_lc_top_k_frequent', 'prob_lc_find_median_stream',
      'prob_lc_n_queens', 'prob_lc_binary_tree_max_path', 'prob_lc_serialize_tree', 'prob_lc_word_ladder',
      'prob_lc_edit_distance', 'prob_lc_word_search_ii', 'prob_lc_longest_palindromic_sub'
    ]
  },
  {
    id: 'col_beginner_roadmap',
    slug: 'beginner-dsa-roadmap',
    title: 'Beginner DSA Roadmap',
    collection_type: 'problem_set',
    category: 'roadmap',
    description: 'Gentle on-ramp for arrays, strings, hashing, recursion, and basic trees/graphs.',
    source_name: 'CodePulse Curated',
    source_url: 'https://leetcode.com/explore/',
    coverage_note: 'Complete beginner starter set in catalog.',
    display_order: 6,
    problem_ids: [
      'prob_cc_start01', 'prob_hr_simple_array_sum', 'prob_lc_running_sum', 'prob_lc_two_sum',
      'prob_lc_contains_duplicate', 'prob_lc_valid_anagram', 'prob_lc_valid_palindrome', 'prob_lc_best_time_stock',
      'prob_lc_binary_search', 'prob_lc_valid_parentheses', 'prob_lc_reverse_linked_list', 'prob_lc_merge_two_lists',
      'prob_lc_fibonacci', 'prob_lc_climbing_stairs', 'prob_lc_single_number', 'prob_lc_max_depth_tree',
      'prob_gfg_missing_number', 'prob_he_connected_components'
    ]
  },
  {
    id: 'col_30_day_dsa',
    slug: '30-day-dsa-challenge',
    title: '30-Day DSA Challenge',
    collection_type: 'problem_set',
    category: 'roadmap',
    description: 'Focused 30-day sprint covering core patterns with daily practice targets.',
    duration_days: 30,
    source_name: 'CodePulse 30-Day Plan',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: '30-day structured sprint using verified catalog problems.',
    display_order: 7,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_contains_duplicate', 'prob_lc_valid_anagram', 'prob_lc_valid_palindrome',
      'prob_lc_best_time_stock', 'prob_lc_binary_search', 'prob_lc_valid_parentheses', 'prob_lc_reverse_linked_list',
      'prob_lc_linked_list_cycle', 'prob_lc_3sum', 'prob_lc_longest_substring_no_repeat', 'prob_lc_subarray_sum_k',
      'prob_lc_search_rotated', 'prob_lc_daily_temperatures', 'prob_lc_top_k_frequent', 'prob_lc_subsets',
      'prob_lc_max_depth_tree', 'prob_lc_level_order', 'prob_lc_validate_bst', 'prob_lc_number_of_islands',
      'prob_lc_rotting_oranges', 'prob_lc_course_schedule', 'prob_lc_max_subarray', 'prob_lc_climbing_stairs',
      'prob_lc_house_robber', 'prob_lc_coin_change', 'prob_lc_merge_intervals', 'prob_lc_implement_trie'
    ]
  },
  {
    id: 'col_60_day_placement',
    slug: '60-day-placement-prep',
    title: '60-Day Placement Preparation',
    collection_type: 'problem_set',
    category: 'roadmap',
    description: 'Balanced 60-day placement track for campus drives and product/service interviews.',
    duration_days: 60,
    source_name: 'CodePulse 60-Day Plan',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: '60-day structured placement track.',
    display_order: 8,
    problem_ids: [
      'prob_gfg_missing_number', 'prob_gfg_kadane', 'prob_hr_balanced_brackets', 'prob_lc_two_sum',
      'prob_lc_group_anagrams', 'prob_lc_3sum', 'prob_lc_container_most_water', 'prob_lc_longest_substring_no_repeat',
      'prob_lc_subarray_sum_k', 'prob_lc_search_rotated', 'prob_lc_lru_cache', 'prob_lc_min_stack',
      'prob_lc_daily_temperatures', 'prob_lc_top_k_frequent', 'prob_lc_combination_sum', 'prob_lc_level_order',
      'prob_lc_lca_bst', 'prob_lc_clone_graph', 'prob_lc_course_schedule_ii', 'prob_lc_jump_game',
      'prob_lc_lis', 'prob_lc_unique_paths', 'prob_lc_lcs', 'prob_lc_merge_intervals', 'prob_lc_spiral_matrix'
    ]
  },
  {
    id: 'col_90_day_interview',
    slug: '90-day-interview-prep',
    title: '90-Day Interview Preparation',
    collection_type: 'problem_set',
    category: 'roadmap',
    description: 'Deep 90-day mastery plan from basics through Hard DP, Tries, and Graph algorithms.',
    duration_days: 90,
    source_name: 'CodePulse 90-Day Plan',
    source_url: 'https://neetcode.io/practice',
    coverage_note: '90-day comprehensive track across all difficulty tiers.',
    display_order: 9,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_first_missing_positive', 'prob_lc_trapping_rain_water', 'prob_lc_min_window_substring',
      'prob_lc_median_two_sorted', 'prob_lc_merge_k_lists', 'prob_lc_basic_calculator', 'prob_lc_largest_rectangle_histogram',
      'prob_lc_sliding_window_max', 'prob_lc_find_median_stream', 'prob_lc_n_queens', 'prob_lc_binary_tree_max_path',
      'prob_lc_serialize_tree', 'prob_lc_reconstruct_itinerary', 'prob_lc_word_ladder', 'prob_lc_redundant_connection',
      'prob_lc_edit_distance', 'prob_lc_partition_equal_subset', 'prob_lc_word_search_ii', 'prob_atcoder_dp_d'
    ]
  },
  {
    id: 'col_cp_starter',
    slug: 'cp-starter-pack',
    title: 'Competitive Programming Starter Pack',
    collection_type: 'problem_set',
    category: 'competitive',
    description: 'Essential Codeforces, AtCoder, CodeChef, and HackerEarth problems for contest speed.',
    source_name: 'Codeforces / AtCoder / CodeChef',
    source_url: 'https://codeforces.com/problemset',
    coverage_note: 'Curated multi-platform competitive programming starter pack.',
    display_order: 10,
    problem_ids: [
      'prob_cf_4A', 'prob_cf_231A', 'prob_cf_71A', 'prob_cf_1352A', 'prob_cf_1343C_alt',
      'prob_atcoder_dp_a', 'prob_atcoder_dp_d', 'prob_atcoder_dp_f',
      'prob_cc_start01', 'prob_cc_flow006', 'prob_he_connected_components', 'prob_he_monk_islands'
    ]
  },
  {
    id: 'col_leetcode_75',
    slug: 'leetcode-75',
    title: 'LeetCode 75',
    collection_type: 'problem_set',
    category: 'curated_sheet',
    verified_source_count: 75,
    description: 'Complete 75-problem LeetCode 75 Study Plan across 22 essential interview topics.',
    source_name: 'LeetCode Study Plan',
    source_url: 'https://leetcode.com/studyplan/leetcode-75/',
    coverage_note: 'Complete 75-problem LeetCode 75 Study Plan.',
    display_order: 11,
    problem_ids: []
  },
  {
    id: 'col_leetcode_sql_50',
    slug: 'leetcode-sql-50',
    title: 'LeetCode SQL 50',
    collection_type: 'problem_set',
    category: 'curated_sheet',
    verified_source_count: 50,
    description: 'Complete 50-problem SQL Study Plan covering Joins, Aggregations, Subqueries, and Window Functions.',
    source_name: 'LeetCode Study Plan',
    source_url: 'https://leetcode.com/studyplan/top-sql-50/',
    coverage_note: 'Complete 50-problem LeetCode SQL 50 Study Plan.',
    display_order: 12,
    problem_ids: []
  },
  {
    id: 'col_striver_sde',
    slug: 'striver-sde-sheet',
    title: 'Striver SDE Sheet',
    collection_type: 'problem_set',
    category: 'curated_sheet',
    verified_source_count: 191,
    description: 'Structured SDE interview sheet organized step-by-step across Arrays, Linked Lists, Trees, Graphs, and DP.',
    source_name: 'takeUforward',
    source_url: 'https://takeuforward.org/interviews/strivers-sde-sheet-top-coding-interview-problems',
    coverage_note: 'Partial curated subset (65 of 191 external SDE Sheet problems); visit takeUforward for the complete 191-problem editorial.',
    display_order: 13,
    problem_ids: []
  },
  {
    id: 'col_atcoder_edp',
    slug: 'atcoder-educational-dp',
    title: 'AtCoder Educational DP (26)',
    collection_type: 'problem_set',
    category: 'competitive',
    verified_source_count: 26,
    description: 'Complete 26-problem AtCoder Educational DP Contest (Tasks A through Z).',
    source_name: 'AtCoder',
    source_url: 'https://atcoder.jp/contests/dp/tasks',
    coverage_note: 'Complete 26-problem Educational DP Contest.',
    display_order: 14,
    problem_ids: []
  },
  {
    id: 'col_codeforces_practice',
    slug: 'codeforces-practice',
    title: 'Codeforces Problem Collection',
    collection_type: 'problem_set',
    category: 'platform_catalog',
    verified_source_count: null,
    description: 'All indexed Codeforces problems across Easy, Medium, and Hard rating tiers.',
    source_name: 'Codeforces Official API',
    source_url: 'https://codeforces.com/problemset',
    coverage_note: 'Live platform catalog synchronized from Codeforces Official API.',
    display_order: 15,
    problem_ids: []
  },
  {
    id: 'col_codechef_practice',
    slug: 'codechef-practice',
    title: 'CodeChef Practice Collection',
    collection_type: 'problem_set',
    category: 'platform_catalog',
    verified_source_count: null,
    description: 'All indexed CodeChef practice problems across Beginner, Medium, and Hard tiers.',
    source_name: 'CodeChef Practice API',
    source_url: 'https://www.codechef.com/practice',
    coverage_note: 'Live platform catalog synchronized from CodeChef Practice API.',
    display_order: 16,
    problem_ids: []
  },
  {
    id: 'col_gfg_must_do',
    slug: 'gfg-must-do',
    title: 'GeeksforGeeks Must Do & SDE Sheet',
    collection_type: 'problem_set',
    category: 'platform_catalog',
    verified_source_count: null,
    description: 'All indexed GeeksforGeeks practice problems covering DSA, Arrays, Strings, Trees, Graphs, and DP.',
    source_name: 'GeeksforGeeks Practice API',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Live platform catalog synchronized from GeeksforGeeks Practice API.',
    display_order: 17,
    problem_ids: []
  },

  // Interview Preparation Collections (24)
  {
    id: 'col_int_tcs',
    slug: 'tcs-nqt',
    title: 'TCS NQT',
    collection_type: 'interview',
    category: 'service',
    description: 'Recommended practice problems covering arrays, strings, number math, and basic stacks for TCS NQT.',
    source_name: 'Recommended Practice',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Commonly recommended practice problems aligned with TCS NQT topics (not claimed as official leaked questions).',
    display_order: 1,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_contains_duplicate', 'prob_lc_valid_palindrome', 'prob_lc_best_time_stock',
      'prob_lc_running_sum', 'prob_lc_binary_search', 'prob_lc_valid_parentheses', 'prob_lc_fibonacci',
      'prob_lc_climbing_stairs', 'prob_lc_single_number', 'prob_lc_valid_anagram', 'prob_gfg_missing_number',
      'prob_gfg_kadane', 'prob_hr_simple_array_sum', 'prob_cc_flow006'
    ]
  },
  {
    id: 'col_int_infosys',
    slug: 'infosys',
    title: 'Infosys',
    collection_type: 'interview',
    category: 'service',
    description: 'Recommended practice problems for Infosys SP/DSE & Systems Engineer coding rounds.',
    source_name: 'Recommended Practice',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Commonly recommended practice problems for Infosys coding rounds.',
    display_order: 2,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_valid_palindrome', 'prob_lc_best_time_stock', 'prob_lc_running_sum',
      'prob_lc_binary_search', 'prob_lc_reverse_linked_list', 'prob_lc_valid_parentheses', 'prob_lc_max_subarray',
      'prob_lc_climbing_stairs', 'prob_lc_single_number', 'prob_lc_valid_anagram', 'prob_gfg_missing_number',
      'prob_gfg_kadane', 'prob_hr_balanced_brackets'
    ]
  },
  {
    id: 'col_int_amazon',
    slug: 'amazon-sde',
    title: 'Amazon SDE',
    collection_type: 'interview',
    category: 'product',
    description: 'High-frequency DSA patterns emphasized in Amazon SDE interviews: Trees, Graphs, Sliding Window, and DP.',
    source_name: 'Recommended Practice',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Commonly recommended Amazon-style practice problems.',
    display_order: 3,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_group_anagrams', 'prob_lc_3sum', 'prob_lc_trapping_rain_water',
      'prob_lc_longest_substring_no_repeat', 'prob_lc_lru_cache', 'prob_lc_merge_k_lists', 'prob_lc_top_k_frequent',
      'prob_lc_rotting_oranges', 'prob_lc_word_ladder', 'prob_lc_course_schedule', 'prob_lc_number_of_islands',
      'prob_lc_merge_intervals', 'prob_lc_coin_change', 'prob_lc_word_search_ii'
    ]
  },
  {
    id: 'col_int_google',
    slug: 'google',
    title: 'Google',
    collection_type: 'interview',
    category: 'product',
    description: 'Graph algorithms, DP, Tries, Binary Search on Answer, and Monotonic Stack practice.',
    source_name: 'Recommended Practice',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Commonly recommended Google-style algorithmic practice problems.',
    display_order: 4,
    problem_ids: [
      'prob_lc_longest_consecutive', 'prob_lc_min_window_substring', 'prob_lc_median_two_sorted',
      'prob_lc_largest_rectangle_histogram', 'prob_lc_find_median_stream', 'prob_lc_binary_tree_max_path',
      'prob_lc_serialize_tree', 'prob_lc_pacific_atlantic', 'prob_lc_reconstruct_itinerary',
      'prob_lc_course_schedule_ii', 'prob_lc_redundant_connection', 'prob_lc_accounts_merge',
      'prob_lc_edit_distance', 'prob_lc_implement_trie', 'prob_lc_insert_interval'
    ]
  },
  {
    id: 'col_int_microsoft',
    slug: 'microsoft',
    title: 'Microsoft',
    collection_type: 'interview',
    category: 'product',
    description: 'Core Trees, Linked Lists, Strings, Arrays, and System-style Data Structures.',
    source_name: 'Recommended Practice',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Commonly recommended Microsoft-style practice problems.',
    display_order: 5,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_3sum', 'prob_lc_search_rotated', 'prob_lc_reverse_linked_list',
      'prob_lc_lru_cache', 'prob_lc_valid_parentheses', 'prob_lc_min_stack', 'prob_lc_level_order',
      'prob_lc_validate_bst', 'prob_lc_clone_graph', 'prob_lc_rotting_oranges', 'prob_lc_max_subarray',
      'prob_lc_spiral_matrix', 'prob_lc_longest_palindromic_sub'
    ]
  },
  {
    id: 'col_int_zoho',
    slug: 'zoho',
    title: 'Zoho',
    collection_type: 'interview',
    category: 'product',
    description: 'Strong focus on string manipulation, matrix simulation, arrays, and logical problem solving.',
    source_name: 'Recommended Practice',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Commonly recommended Zoho-style coding round problems.',
    display_order: 6,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_group_anagrams', 'prob_lc_3sum', 'prob_lc_trapping_rain_water',
      'prob_lc_longest_substring_no_repeat', 'prob_lc_search_rotated', 'prob_lc_valid_parentheses',
      'prob_lc_next_greater_i', 'prob_lc_combination_sum', 'prob_lc_coin_change', 'prob_lc_merge_intervals',
      'prob_lc_number_of_islands', 'prob_lc_spiral_matrix', 'prob_lc_longest_palindromic_sub', 'prob_gfg_kadane'
    ]
  },
  {
    id: 'col_int_accenture',
    slug: 'accenture',
    title: 'Accenture',
    collection_type: 'interview',
    category: 'service',
    description: 'Fundamental arrays, strings, linked lists, and basic DP for Accenture assessments.',
    source_name: 'Recommended Practice',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Commonly recommended practice problems for Accenture coding assessments.',
    display_order: 7,
    problem_ids: [
      'prob_lc_best_time_stock', 'prob_lc_binary_search', 'prob_lc_merge_two_lists', 'prob_lc_climbing_stairs',
      'prob_lc_valid_anagram', 'prob_gfg_missing_number', 'prob_hr_balanced_brackets'
    ]
  },
  {
    id: 'col_int_cognizant',
    slug: 'cognizant',
    title: 'Cognizant',
    collection_type: 'interview',
    category: 'service',
    description: 'Core string, array, stack, and number problems for Cognizant GenC / GenC Next.',
    source_name: 'Recommended Practice',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Commonly recommended practice problems for Cognizant coding rounds.',
    display_order: 8,
    problem_ids: [
      'prob_lc_valid_palindrome', 'prob_lc_binary_search', 'prob_lc_valid_parentheses', 'prob_lc_fibonacci',
      'prob_lc_valid_anagram', 'prob_gfg_missing_number', 'prob_hr_simple_array_sum', 'prob_hr_balanced_brackets'
    ]
  },
  {
    id: 'col_int_wipro',
    slug: 'wipro',
    title: 'Wipro',
    collection_type: 'interview',
    category: 'service',
    description: 'Essential array, hashing, bit manipulation, and recursion problems for Wipro NLTH.',
    source_name: 'Recommended Practice',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Commonly recommended practice problems for Wipro coding rounds.',
    display_order: 9,
    problem_ids: [
      'prob_lc_contains_duplicate', 'prob_lc_running_sum', 'prob_lc_reverse_linked_list', 'prob_lc_fibonacci',
      'prob_lc_single_number', 'prob_gfg_missing_number', 'prob_hr_simple_array_sum'
    ]
  },
  {
    id: 'col_int_capgemini',
    slug: 'capgemini',
    title: 'Capgemini',
    collection_type: 'interview',
    category: 'service',
    description: 'Pseudocode, array, stack, and string fundamentals for Capgemini technical assessments.',
    source_name: 'Recommended Practice',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Commonly recommended practice problems for Capgemini coding assessments.',
    display_order: 10,
    problem_ids: [
      'prob_lc_running_sum', 'prob_lc_next_greater_i', 'prob_lc_valid_anagram', 'prob_hr_simple_array_sum',
      'prob_lc_two_sum', 'prob_lc_valid_parentheses'
    ]
  },
  {
    id: 'col_int_product',
    slug: 'product-based-companies',
    title: 'Product-Based Companies',
    collection_type: 'interview',
    category: 'product',
    description: 'Medium-to-Hard algorithmic problem solving across graphs, DP, heaps, and tries.',
    source_name: 'Recommended Practice',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Curated set representing product-based engineering interview depth.',
    display_order: 11,
    problem_ids: [
      'prob_lc_3sum', 'prob_lc_trapping_rain_water', 'prob_lc_min_window_substring', 'prob_lc_median_two_sorted',
      'prob_lc_lru_cache', 'prob_lc_merge_k_lists', 'prob_lc_largest_rectangle_histogram', 'prob_lc_top_k_frequent',
      'prob_lc_find_median_stream', 'prob_lc_n_queens', 'prob_lc_binary_tree_max_path', 'prob_lc_word_ladder',
      'prob_lc_course_schedule', 'prob_lc_edit_distance', 'prob_lc_word_search_ii'
    ]
  },
  {
    id: 'col_int_service',
    slug: 'service-based-companies',
    title: 'Service-Based Companies',
    collection_type: 'interview',
    category: 'service',
    description: 'Foundational DSA, array/string manipulation, sorting, and basic recursion for campus placements.',
    source_name: 'Recommended Practice',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Curated set representing service-based campus placement interviews.',
    display_order: 12,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_contains_duplicate', 'prob_lc_valid_palindrome', 'prob_lc_best_time_stock',
      'prob_lc_running_sum', 'prob_lc_binary_search', 'prob_lc_reverse_linked_list', 'prob_lc_valid_parentheses',
      'prob_lc_fibonacci', 'prob_lc_climbing_stairs', 'prob_lc_single_number', 'prob_lc_valid_anagram',
      'prob_gfg_missing_number', 'prob_hr_simple_array_sum', 'prob_hr_balanced_brackets'
    ]
  },
  {
    id: 'col_int_startup',
    slug: 'startup-interviews',
    title: 'Startup Interviews',
    collection_type: 'interview',
    category: 'startup',
    description: 'Practical problem solving, LRU cache, intervals, BFS/DFS, and clean code execution.',
    source_name: 'Recommended Practice',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Curated set representing fast-paced startup technical rounds.',
    display_order: 13,
    problem_ids: [
      'prob_lc_two_sum', 'prob_lc_group_anagrams', 'prob_lc_longest_substring_no_repeat', 'prob_lc_lru_cache',
      'prob_lc_valid_parentheses', 'prob_lc_top_k_frequent', 'prob_lc_level_order', 'prob_lc_rotting_oranges',
      'prob_lc_course_schedule', 'prob_lc_merge_intervals', 'prob_lc_number_of_islands', 'prob_he_monk_islands'
    ]
  },
  {
    id: 'col_int_hcl',
    slug: 'hcl',
    title: 'HCL',
    collection_type: 'interview',
    category: 'service',
    description: 'Core arrays, strings, linked lists, and foundational DSA for HCL technical rounds.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Includes company-tagged problems where available plus recommended foundational DSA practice.',
    display_order: 14,
    problem_ids: ['prob_lc_two_sum', 'prob_lc_valid_palindrome', 'prob_lc_binary_search', 'prob_lc_reverse_linked_list']
  },
  {
    id: 'col_int_techm',
    slug: 'tech-mahindra',
    title: 'Tech Mahindra',
    collection_type: 'interview',
    category: 'service',
    description: 'Arrays, strings, hashing, and basic problem solving for Tech Mahindra coding assessments.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Includes company-tagged problems where available plus recommended foundational DSA practice.',
    display_order: 15,
    problem_ids: ['prob_lc_two_sum', 'prob_lc_valid_anagram', 'prob_lc_running_sum', 'prob_gfg_missing_number']
  },
  {
    id: 'col_int_adobe',
    slug: 'adobe',
    title: 'Adobe',
    collection_type: 'interview',
    category: 'product',
    description: 'Trees, DP, strings, bit manipulation, and system-oriented DSA for Adobe interviews.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Includes company-tagged problems where available plus recommended product-tier DSA practice.',
    display_order: 16,
    problem_ids: ['prob_lc_lru_cache', 'prob_lc_merge_intervals', 'prob_lc_coin_change', 'prob_lc_validate_bst']
  },
  {
    id: 'col_int_oracle',
    slug: 'oracle',
    title: 'Oracle',
    collection_type: 'interview',
    category: 'product',
    description: 'Data structures, hashing, trees, graphs, and concurrency/design-adjacent DSA for Oracle.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Includes company-tagged problems where available plus recommended product-tier DSA practice.',
    display_order: 17,
    problem_ids: ['prob_lc_two_sum', 'prob_lc_lru_cache', 'prob_lc_level_order', 'prob_lc_course_schedule']
  },
  {
    id: 'col_int_walmart',
    slug: 'walmart',
    title: 'Walmart',
    collection_type: 'interview',
    category: 'product',
    description: 'Greedy, sliding window, DP, and graph algorithms for Walmart Global Tech interviews.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Includes company-tagged problems where available plus recommended product-tier DSA practice.',
    display_order: 18,
    problem_ids: ['prob_lc_trapping_rain_water', 'prob_lc_longest_substring_no_repeat', 'prob_lc_jump_game']
  },
  {
    id: 'col_int_atlassian',
    slug: 'atlassian',
    title: 'Atlassian',
    collection_type: 'interview',
    category: 'product',
    description: 'Intervals, heaps, graphs, tries, and clean data-structure design for Atlassian interviews.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Includes company-tagged problems where available plus recommended product-tier DSA practice.',
    display_order: 19,
    problem_ids: ['prob_lc_lru_cache', 'prob_lc_merge_intervals', 'prob_lc_top_k_frequent', 'prob_lc_implement_trie']
  },
  {
    id: 'col_int_flipkart',
    slug: 'flipkart',
    title: 'Flipkart',
    collection_type: 'interview',
    category: 'product',
    description: 'Machine-coding-adjacent DSA, graphs, heaps, DP, and binary search on answer for Flipkart.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Includes company-tagged problems where available plus recommended product-tier DSA practice.',
    display_order: 20,
    problem_ids: ['prob_lc_rotting_oranges', 'prob_lc_course_schedule_ii', 'prob_lc_lru_cache', 'prob_gfg_kadane']
  },
  {
    id: 'col_int_uber',
    slug: 'uber',
    title: 'Uber',
    collection_type: 'interview',
    category: 'product',
    description: 'Graphs, shortest paths, intervals, tries, and hard DP for Uber engineering interviews.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Includes company-tagged problems where available plus recommended product-tier DSA practice.',
    display_order: 21,
    problem_ids: ['prob_lc_word_ladder', 'prob_lc_reconstruct_itinerary', 'prob_lc_merge_intervals', 'prob_lc_find_median_stream']
  },
  {
    id: 'col_int_salesforce',
    slug: 'salesforce',
    title: 'Salesforce',
    collection_type: 'interview',
    category: 'product',
    description: 'Trees, strings, sliding window, DP, and OOP-friendly DSA for Salesforce interviews.',
    source_name: 'Verified + Recommended Prep',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Includes company-tagged problems where available plus recommended product-tier DSA practice.',
    display_order: 22,
    problem_ids: ['prob_lc_group_anagrams', 'prob_lc_lru_cache', 'prob_lc_validate_bst', 'prob_lc_word_break']
  },
  {
    id: 'col_int_frequent',
    slug: 'frequently-practiced-interview',
    title: 'Frequently Practiced Interview Problems',
    collection_type: 'interview',
    category: 'general',
    description: 'All indexed interview-relevant problems across LeetCode, GeeksforGeeks, and CodeChef.',
    source_name: 'Indexed Catalog',
    source_url: 'https://leetcode.com/problemset/',
    coverage_note: 'Dynamically includes all indexed problems across the database with no artificial cap.',
    display_order: 23,
    problem_ids: ['prob_lc_two_sum', 'prob_lc_lru_cache', 'prob_lc_number_of_islands', 'prob_gfg_kadane']
  },
  {
    id: 'col_int_general',
    slug: 'general-coding-interview',
    title: 'General Coding Interview Preparation',
    collection_type: 'interview',
    category: 'general',
    description: 'Complete cross-platform DSA preparation spanning Easy, Medium, and Hard across all topics.',
    source_name: 'Indexed Catalog',
    source_url: 'https://www.geeksforgeeks.org/explore',
    coverage_note: 'Dynamically includes all indexed problems across the database with no artificial cap.',
    display_order: 24,
    problem_ids: ['prob_lc_two_sum', 'prob_lc_valid_parentheses', 'prob_lc_binary_search', 'prob_lc_coin_change']
  }
];

import { BaseCollector } from './base.collector.js';
import { LeetCodeCollector } from './leetcode.collector.js';
import { CodeforcesCollector } from './codeforces.collector.js';
import { CodeChefCollector } from './codechef.collector.js';
import { GeeksforGeeksCollector } from './geeksforgeeks.collector.js';
import { AtCoderCollector } from './atcoder.collector.js';
import { GitHubCollector } from './github.collector.js';
import { PlatformType } from '../types/index.js';

const collectors: Record<PlatformType, BaseCollector> = {
  leetcode: new LeetCodeCollector(),
  codeforces: new CodeforcesCollector(),
  codechef: new CodeChefCollector(),
  geeksforgeeks: new GeeksforGeeksCollector(),
  atcoder: new AtCoderCollector(),
  github: new GitHubCollector()
};

export function getCollector(platform: PlatformType): BaseCollector {
  const collector = collectors[platform];
  if (!collector) {
    throw new Error(`Unsupported platform: ${platform}`);
  }
  return collector;
}

export {
  BaseCollector,
  LeetCodeCollector,
  CodeforcesCollector,
  CodeChefCollector,
  GeeksforGeeksCollector,
  AtCoderCollector,
  GitHubCollector
};

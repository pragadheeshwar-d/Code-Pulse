import { PlatformType } from '../../types/index.js';
import { IVerificationAdapter } from '../verification.types.js';
import { BaseVerificationAdapter } from './base.adapter.js';
import { LeetCodeVerificationAdapter } from './leetcode.adapter.js';
import { CodeforcesVerificationAdapter } from './codeforces.adapter.js';
import { CodeChefVerificationAdapter } from './codechef.adapter.js';
import { GeeksforGeeksVerificationAdapter } from './geeksforgeeks.adapter.js';
import { AtCoderVerificationAdapter } from './atcoder.adapter.js';

const adapters: Partial<Record<PlatformType, IVerificationAdapter>> = {
  leetcode: new LeetCodeVerificationAdapter(),
  codeforces: new CodeforcesVerificationAdapter(),
  codechef: new CodeChefVerificationAdapter(),
  geeksforgeeks: new GeeksforGeeksVerificationAdapter(),
  atcoder: new AtCoderVerificationAdapter()
};

export function getVerificationAdapter(platform: PlatformType): IVerificationAdapter {
  const adapter = adapters[platform];
  if (!adapter) {
    throw new Error(`Unsupported platform for verification: ${platform}`);
  }
  return adapter;
}

export {
  BaseVerificationAdapter,
  LeetCodeVerificationAdapter,
  CodeforcesVerificationAdapter,
  CodeChefVerificationAdapter,
  GeeksforGeeksVerificationAdapter,
  AtCoderVerificationAdapter
};

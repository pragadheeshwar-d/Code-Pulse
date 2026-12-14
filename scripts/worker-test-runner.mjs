// Placeholder until a local Wrangler request harness is installed.
// Keep this command explicit so CI never mislabels backend tests as Worker tests.
console.error('Worker integration test harness is not installed; no Worker tests were run.');
process.exitCode = 2;

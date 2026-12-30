/**
 * Demo data (PAR-167): the demo world, the demo clock and the benchmark.
 * A build without `EXPO_PUBLIC_PARABOLIC_LABS=1` shows none of them.
 *
 * Read `LABS` to decide what to show. To keep a module out of the bundle, write the condition out where the `require`
 * is: Metro drops it only when it can see the literal.
 */
export const LABS = process.env.EXPO_PUBLIC_PARABOLIC_LABS === '1';

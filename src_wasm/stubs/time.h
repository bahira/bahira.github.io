#ifndef TIME_STUB_H
#define TIME_STUB_H
#define CLOCK_MONOTONIC 1
struct timespec { long long tv_sec; long tv_nsec; };
static inline int clock_gettime(int clk, struct timespec *ts) { (void)clk; ts->tv_sec = 0; ts->tv_nsec = 0; return 0; }
#endif

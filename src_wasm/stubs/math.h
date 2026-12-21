#ifndef MATH_STUB_H
#define MATH_STUB_H
float fmaf(float a, float b, float c);
long long llround(double x);
float fabsf(float x);
double fabs(double x);
double log2(double x);
#define isfinite(x) __builtin_isfinite(x)
#endif

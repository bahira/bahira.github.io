#ifndef STDLIB_STUB_H
#define STDLIB_STUB_H
#include <stddef.h>
void *malloc(size_t n);
void free(void *p);
void qsort(void *base, size_t nmemb, size_t size, int (*compar)(const void *, const void *));
static inline int abs(int x) { return x < 0 ? -x : x; }
#endif

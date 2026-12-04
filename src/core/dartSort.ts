/**
 * Exact port of Dart's `List.sort` (dart:_internal `Sort`, Dart SDK 3.11.5: insertion sort up to 32 elements,
 * otherwise Yaroslavskiy dual-pivot quicksort). Dart's sort is NOT stable, so rows whose sort keys tie end up in an
 * algorithm-specific order, and FIFO hands bonuses to tied rows in that order. Using the same algorithm on the same
 * input order reproduces the Dart app's per-row results exactly (verified against a Dart run, docs/port-spec.md §15).
 * Sorts `a` in place.
 */
type Cmp<E> = (x: E, y: E) => number

export function dartSort<E>(a: E[], compare: Cmp<E>): void {
  doSort(a, 0, a.length - 1, compare)
}

function doSort<E>(a: E[], left: number, right: number, compare: Cmp<E>): void {
  if (right - left <= 32) insertionSort(a, left, right, compare)
  else dualPivotQuicksort(a, left, right, compare)
}

function insertionSort<E>(a: E[], left: number, right: number, compare: Cmp<E>): void {
  for (let i = left + 1; i <= right; i++) {
    const el = a[i]
    let j = i
    while (j > left && compare(a[j - 1], el) > 0) { a[j] = a[j - 1]; j-- }
    a[j] = el
  }
}

/** The five-element sorting network Dart uses to choose the pivots. */
function pickPivots<E>(a: E[], left: number, right: number, compare: Cmp<E>) {
  const sixth = Math.trunc((right - left + 1) / 6)
  const i1 = left + sixth, i5 = right - sixth, i3 = Math.trunc((left + right) / 2), i2 = i3 - sixth, i4 = i3 + sixth
  const e = [a[i1], a[i2], a[i3], a[i4], a[i5]]
  const swap = (x: number, y: number) => { if (compare(e[x], e[y]) > 0) { const t = e[x]; e[x] = e[y]; e[y] = t } }
  swap(0, 1); swap(3, 4); swap(0, 2); swap(1, 2); swap(0, 3); swap(2, 3); swap(1, 4); swap(1, 2); swap(3, 4)
  a[i1] = e[0]; a[i3] = e[2]; a[i5] = e[4]; a[i2] = a[left]; a[i4] = a[right]
  return { p1: e[1], p2: e[3], i1, i5 }
}

function dualPivotQuicksort<E>(a: E[], left: number, right: number, compare: Cmp<E>): void {
  const { p1, p2, i1, i5 } = pickPivots(a, left, right, compare)
  let less = left + 1, great = right - 1
  const equal = compare(p1, p2) === 0
  if (equal) {
    for (let k = less; k <= great; k++) {
      const ak = a[k]
      let comp = compare(ak, p1)
      if (comp === 0) continue
      if (comp < 0) { if (k !== less) { a[k] = a[less]; a[less] = ak } less++; continue }
      for (;;) {
        comp = compare(a[great], p1)
        if (comp > 0) { great--; continue }
        if (comp < 0) { a[k] = a[less]; a[less++] = a[great]; a[great--] = ak } else { a[k] = a[great]; a[great--] = ak }
        break
      }
    }
  } else {
    for (let k = less; k <= great; k++) {
      const ak = a[k]
      if (compare(ak, p1) < 0) { if (k !== less) { a[k] = a[less]; a[less] = ak } less++; continue }
      if (compare(ak, p2) <= 0) continue
      for (;;) {
        if (compare(a[great], p2) > 0) { great--; if (great < k) break; continue }
        if (compare(a[great], p1) < 0) { a[k] = a[less]; a[less++] = a[great]; a[great--] = ak } else { a[k] = a[great]; a[great--] = ak }
        break
      }
    }
  }
  a[left] = a[less - 1]; a[less - 1] = p1
  a[right] = a[great + 1]; a[great + 1] = p2
  doSort(a, left, less - 2, compare)
  doSort(a, great + 2, right, compare)
  if (equal) return
  if (less < i1 && great > i5) {
    while (compare(a[less], p1) === 0) less++
    while (compare(a[great], p2) === 0) great--
    for (let k = less; k <= great; k++) {
      const ak = a[k]
      if (compare(ak, p1) === 0) { if (k !== less) { a[k] = a[less]; a[less] = ak } less++; continue }
      if (compare(ak, p2) !== 0) continue
      for (;;) {
        if (compare(a[great], p2) === 0) { great--; if (great < k) break; continue }
        if (compare(a[great], p1) < 0) { a[k] = a[less]; a[less++] = a[great]; a[great--] = ak } else { a[k] = a[great]; a[great--] = ak }
        break
      }
    }
  }
  doSort(a, less, great, compare)
}

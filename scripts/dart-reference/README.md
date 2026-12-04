# Dart reference for the parity test

`data/dart_reference.json.gz` is the output of the original Dart app (tag `flutter-final`) on `data/input.xlsx`.
`tests/parity.test.ts` compares the TypeScript pipeline with it row by row.

Regenerate it only if `data/input.xlsx` changes:

```bash
W=$(mktemp -d)/dart && git worktree add --detach "$W" flutter-final
cp scripts/dart-reference/dump_reference_test.dart "$W/debt_matching/test/"
cd "$W/debt_matching" && flutter pub get && dart run build_runner build --delete-conflicting-outputs
flutter test test/dump_reference_test.dart        # writes /tmp/dart_reference.json
# then compact it into data/dart_reference.json.gz (columns listed in tests/parity.test.ts)
git worktree remove "$W"
```

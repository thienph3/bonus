import 'dart:convert';
import 'dart:io';
import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:debt_matching/data/database/app_database.dart';
import 'package:debt_matching/data/services/import_service.dart';
import 'package:debt_matching/data/services/calculate_service.dart';

/// Dumps the Dart pipeline output for data/input.xlsx as JSON (reference for the TS port parity test).
void main() {
  test('dump reference', () async {
    final db = AppDatabase.forTesting(NativeDatabase.memory());
    AppDatabase.instance = db;
    AppDatabase.testMode = true;
    final ir = await ImportService().importFromExcel('../data/input.xlsx', (_) {});
    final runId = ir['runId'] as String;
    final stats = await CalculateService().calculate(runId, (_) {}, (_) {});
    final datas = {for (final d in await (db.select(db.mainDatas)..where((t) => t.runId.equals(runId))).get()) d.id: d};
    final results = await (db.select(db.results)..where((t) => t.runId.equals(runId))).get();
    final matchings = await (db.select(db.matchingDetails)..where((t) => t.runId.equals(runId))).get();
    int? day(DateTime? d) => d == null ? null : DateTime.utc(d.year, d.month, d.day).millisecondsSinceEpoch ~/ 86400000;
    final rows = results.map((r) {
      final d = datas[r.mainDataId]!;
      return {
        'idx': d.idx, 'documentDate': day(d.documentDate), 'documentNumber': d.documentNumber,
        'increase': d.increase, 'decrease': d.decrease, 'adjustIncrease': d.adjustIncrease, 'adjustDecrease': d.adjustDecrease,
        'customerCode': d.customerCode, 'branch': d.branch, 'seasonalCode': d.seasonalCode, 'salesMethod': d.salesMethod,
        'paymentPeriod': d.paymentPeriod,
        'originalIdx': r.originalIdx, 'type': r.type, 'status': r.calculateStatus, 'message': r.calculateMessage, 'sortedIdx': r.sortedIdx,
        'paymentDueDate': day(r.paymentDueDate), 'pdd1': day(r.paymentDueDate1), 'pdd2': day(r.paymentDueDate2), 'pdd3': day(r.paymentDueDate3),
        'b1': r.bonus1, 'b2': r.bonus2, 'b3': r.bonus3,
      };
    }).toList();
    final m = matchings.map((x) => {'resultId': x.resultId, 'inc': x.increaseDocNumber, 'dec': x.decreaseDocNumber, 'decDate': day(x.decreaseDate), 'amount': x.amountMatched, 'tier': x.bonusTier}).toList();
    File('/tmp/dart_reference.json').writeAsStringSync(jsonEncode({'stats': stats.map((k, v) => MapEntry(k, v.toString())), 'rows': rows, 'matchingCount': m.length, 'matching': m,
      'matchingByTier': {for (final t in ['bonus_1', 'bonus_2', 'bonus_3', 'none']) t: m.where((x) => x['tier'] == t).fold<int>(0, (s, x) => s + (x['amount'] as int))}}));
    await db.close();
  }, timeout: const Timeout(Duration(minutes: 10)));
}

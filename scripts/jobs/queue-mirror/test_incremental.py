import contextlib
import io
import pathlib
import sys
import types
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

fake = types.ModuleType('migrate')
fake.pg = lambda sql: []
fake.d1 = lambda sql: {'success': True, 'result': [{'results': []}]}
fake.coltypes = lambda table: []
fake.pk_of = lambda table: 'id'
fake.norm_ts = lambda value: value
fake.d1_columns = lambda table: {'id', 'updated_at', 'status'}
fake.PG_METRICS = {'query_count': 0, 'response_body_bytes': 0}
sys.modules['migrate'] = fake
import repair


class IncrementalMirrorTests(unittest.TestCase):
    def setUp(self):
        self.types = [
            ('id', 'uuid', 'uuid'),
            ('updated_at', 'timestamp with time zone', 'timestamptz'),
            ('status', 'text', 'text'),
        ]

    def test_live_api_timestamp_formats_are_normalized(self):
        cases = {
            '2026-12-22T18:05:46.813639+00': '2026-12-22T18:05:46.813639Z',
            '2026-12-01T19:45:09.87737+00:00': '2026-12-01T19:45:09.877370Z',
            '2026-12-01T19:45:09.7+0000': '2026-12-01T19:45:09.700000Z',
        }
        for source, expected in cases.items():
            with self.subTest(source=source):
                self.assertEqual(repair.iso_utc(source), expected)

    def test_delta_sql_is_bounded_and_keyset_paged(self):
        queries = []
        first = [
            {'id':str(i), 'updated_at':'2026-12-22T00:00:00.000001Z', 'status':'updated'}
            for i in range(repair.PAGE)
        ]
        last = [{'id':'last', 'updated_at':'2026-12-22T00:00:01.000001Z', 'status':'updated'}]
        def fake_pg(sql):
            queries.append(sql)
            return first if len(queries) == 1 else last
        with mock.patch.object(repair, 'coltypes', return_value=self.types), \
             mock.patch.object(repair, 'pk_of', return_value='id'), \
             mock.patch.object(repair, 'pg', side_effect=fake_pg):
            types, pk, rows = repair.pg_rows_delta(
                'videos', '2026-12-21T00:00:00.123456Z', '2026-12-23T00:00:00.000000Z')
        self.assertEqual(len(rows), repair.PAGE + 1)
        self.assertEqual(len(queries), 2)
        self.assertIn('"updated_at" >=', queries[0])
        self.assertIn('"updated_at" <=', queries[0])
        self.assertIn('order by "updated_at","id" limit 400', queries[0].lower())
        self.assertIn('("updated_at","id") >', queries[1])
        self.assertNotIn('OFFSET', queries[0].upper())
        self.assertNotIn('COUNT(*)', queries[0].upper())

    def test_delta_applies_only_when_postgres_timestamp_is_strictly_newer(self):
        pg = {'id':'row-1', 'updated_at':'2026-12-22T00:00:02.000000Z', 'status':'new'}
        d1 = {'id':'row-1', 'updated_at':'2026-12-22T00:00:01.000000Z', 'status':'old'}
        diff = repair.build_diff('videos', self.types, 'id', [pg], {'id','updated_at','status'},
                                 'id', [d1], 'updated_at-delta', '2026-12-22T00:00:03.000000Z')
        self.assertEqual(diff['safe_changed'], ['row-1'])
        self.assertEqual(diff['conflicts'], [])

    def test_timestamps_compare_in_utc_at_d1_millisecond_precision(self):
        self.assertEqual(
            repair.canon('2026-12-22T18:05:46.813639+00'),
            repair.canon('2026-12-22T18:05:46.813000Z'),
        )
        self.assertNotEqual(
            repair.canon('2026-12-22T18:05:46.814000Z'),
            repair.canon('2026-12-22T18:05:46.813000Z'),
        )

    def test_equal_millisecond_updated_at_with_content_drift_stays_blocked(self):
        pg = {'id':'row-1', 'updated_at':'2026-12-22T18:05:46.813639+00', 'status':'new'}
        d1 = {'id':'row-1', 'updated_at':'2026-12-22T18:05:46.813000Z', 'status':'old'}
        diff = repair.build_diff('videos', self.types, 'id', [pg], {'id','updated_at','status'},
                                 'id', [d1], 'updated_at-delta', '2026-12-22T18:06:00Z')
        self.assertEqual(diff['safe_changed'], [])
        self.assertEqual(diff['conflicts'][0]['reason'], 'equal updated_at with different content')

    def test_equal_timestamp_different_content_is_a_blocker(self):
        pg = {'id':'row-1', 'updated_at':'2026-12-22T00:00:02.123456Z', 'status':'new'}
        d1 = {'id':'row-1', 'updated_at':'2026-12-22T00:00:02.123456Z', 'status':'old'}
        diff = repair.build_diff('videos', self.types, 'id', [pg], {'id','updated_at','status'},
                                 'id', [d1], 'updated_at-delta', '2026-12-22T00:00:03.000000Z')
        self.assertEqual(diff['safe_changed'], [])
        self.assertEqual(diff['conflicts'][0]['reason'], 'equal updated_at with different content')

    def test_d1_newer_row_is_a_blocker(self):
        pg = {'id':'row-1', 'updated_at':'2026-12-22T00:00:02.000000Z', 'status':'old'}
        d1 = {'id':'row-1', 'updated_at':'2026-12-22T00:00:03.000000Z', 'status':'new'}
        diff = repair.build_diff('videos', self.types, 'id', [pg], {'id','updated_at','status'},
                                 'id', [d1], 'updated_at-delta', '2026-12-22T00:00:04.000000Z')
        self.assertEqual(diff['safe_changed'], [])
        self.assertEqual(diff['conflicts'][0]['reason'], 'D1 newer than Postgres')

    def test_weekly_bookkeeping_changes_are_reported_not_overwritten(self):
        types = [('id','uuid','uuid'),('started_at','timestamp with time zone','timestamptz'),('metadata','jsonb','jsonb')]
        pg = {'id':'run-1','started_at':'2026-12-22T00:00:00Z','metadata':{'purged':True}}
        d1 = {'id':'run-1','started_at':'2026-12-22T00:00:00Z','metadata':{'purged':False}}
        diff = repair.build_diff('video_automation_runs', types, 'id', [pg], {'id','started_at','metadata'},
                                 'id', [d1], 'full-weekly-reconcile', '2026-12-22T00:00:01Z')
        self.assertEqual(diff['safe_changed'], [])
        self.assertEqual(diff['conflicts'][0]['reason'], 'full-read-only table has no comparable updated_at')

    def test_delta_sql_has_strict_write_guard_and_bookkeeping_is_insert_only(self):
        row = {'id':'row-1','updated_at':'2026-12-22T00:00:02.123456Z','status':'new'}
        delta_sql = repair.build_statements('videos',['row-1'],{'row-1':row},self.types,
                                           {'id','updated_at','status'},'id')[0]
        self.assertIn('excluded."updated_at" > "videos"."updated_at"', delta_sql)
        book_types = [('id','uuid','uuid'),('created_at','timestamp with time zone','timestamptz'),('reason','text','text')]
        book_row = {'id':'skip-1','created_at':'2026-12-22T00:00:00Z','reason':'new'}
        book_sql = repair.build_statements('video_branch_skips',['skip-1'],{'skip-1':book_row},book_types,
                                           {'id','created_at','reason'},'id')[0]
        self.assertIn('ON CONFLICT("id") DO NOTHING', book_sql)
        self.assertNotIn('DO UPDATE', book_sql)

    def test_default_run_labels_weekly_tables_as_skipped(self):
        def diff_delta(table, watermark, cutoff):
            return self._empty_diff(table, 'updated_at-delta', cutoff)
        with mock.patch.object(repair, 'd1_watermarks', return_value={t:{'as_of':'2026-12-21T00:00:00Z'} for t in repair.DELTA_TABLES}), \
             mock.patch.object(repair, 'pg_cutoff', return_value='2026-12-22T00:00:00.000000Z'), \
             mock.patch.object(repair, 'diff_delta', side_effect=diff_delta), \
             mock.patch.object(repair, 'write_watermarks'), \
             contextlib.redirect_stdout(io.StringIO()) as output:
            code = repair.main([])
        self.assertEqual(code, 0)
        self.assertIn('weekly-full-reconcile-only', output.getvalue())
        self.assertIn('video_automation_runs', output.getvalue())
        self.assertIn('video_branch_skips', output.getvalue())

    def test_no_watermark_falls_back_to_full_and_dry_run_does_not_write_watermarks(self):
        def full_diff(table, as_of, mode='full-reconcile'):
            return self._empty_diff(table, 'full-no-watermark', as_of)
        with (
            mock.patch.object(repair, 'd1_watermarks', return_value={}),
            mock.patch.object(repair, 'pg_cutoff', return_value='2026-12-22T00:00:00.000000Z'),
            mock.patch.object(repair, 'diff_full', side_effect=full_diff) as full,
            mock.patch.object(repair, 'diff_delta') as delta,
            mock.patch.object(repair, 'write_watermarks') as write,
            contextlib.redirect_stdout(io.StringIO()) as output,
        ):
            code = repair.main([])
        self.assertEqual(code, 0)
        self.assertEqual(full.call_count, len(repair.DELTA_TABLES))
        delta.assert_not_called()
        write.assert_not_called()
        self.assertIn('full-bootstrap-dry-run', output.getvalue())

    def test_weekly_reconcile_path_is_explicit_and_labeled(self):
        def full_diff(table, as_of, mode='full-reconcile'):
            self.assertEqual(mode, 'full-weekly-reconcile')
            return self._empty_diff(table, mode, as_of)
        with (
            mock.patch.object(repair, 'diff_full', side_effect=full_diff),
            mock.patch.object(repair, 'pg_cutoff') as cutoff,
            mock.patch.object(repair, 'write_watermarks'),
            contextlib.redirect_stdout(io.StringIO()) as output,
        ):
            code = repair.main(['--full-reconcile','video_automation_runs','video_branch_skips'])
        self.assertEqual(code, 0)
        cutoff.assert_not_called()
        self.assertIn('weekly-full-reconcile', output.getvalue())

    def test_watermark_write_records_per_table_timestamp_and_mode(self):
        calls = []
        with mock.patch.object(repair, 'd1', side_effect=lambda sql: calls.append(sql) or {'success':True}):
            repair.write_watermarks([
                ('videos','2026-12-22T00:00:00Z','updated_at-delta'),
                ('video_branch_skips','2026-12-22T01:00:00Z','full-weekly-reconcile'),
            ])
        self.assertEqual(len(calls), 2)
        self.assertIn('CREATE TABLE IF NOT EXISTS "queue_mirror_watermarks"', calls[0])
        self.assertIn("('videos','2026-12-22T00:00:00.000000Z','updated_at-delta')", calls[1])
        self.assertIn("('video_branch_skips','2026-12-22T01:00:00.000000Z','full-weekly-reconcile')", calls[1])
        self.assertIn('ON CONFLICT(table_name) DO UPDATE', calls[1])

    def test_read_only_endpoint_and_response_byte_metrics(self):
        import importlib.util
        import io as io_module
        migrate_path = pathlib.Path(repair.__file__).with_name('migrate.py')
        with mock.patch('builtins.open', side_effect=lambda *args, **kwargs: io_module.StringIO('dummy-token')):
            spec = importlib.util.spec_from_file_location('migrate_real_for_test', migrate_path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
        class FakeResponse:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self): return b'[{"probe":1}]'
        with mock.patch.object(module.urllib.request, 'urlopen', return_value=FakeResponse()) as opened:
            self.assertEqual(module.pg('select 1 as probe'), [{'probe':1}])
        request = opened.call_args[0][0]
        self.assertTrue(request.full_url.endswith('/database/query/read-only'))
        self.assertEqual(module.PG_METRICS['query_count'], 1)
        self.assertEqual(module.PG_METRICS['response_body_bytes'], len(b'[{"probe":1}]'))

    @staticmethod
    def _empty_diff(table, mode, as_of):
        return {
            'table':table,'mode':mode,'as_of':as_of,'pg_rows':0,'d1_rows':0,
            'missing':[],'extra':[],'changed':[],'safe_changed':[],'conflicts':[],
            'pcols':[],'dcols':[],'cmp_cols':[],'pk':'id','dpk':'id','pmap':{},'dmap':{},'types':[],
        }


if __name__ == '__main__':
    unittest.main()

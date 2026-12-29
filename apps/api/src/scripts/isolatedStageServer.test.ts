import {stageDatabaseUrl} from './isolatedStageServer';
describe('dedicated stage database guard',()=>{
  const valid={DIVINE_QUEUE_STAGE_HOST:'true',RENDER_SERVICE_NAME:'divinecode-queue-stage-abcd',
    DIVINE_STAGE_DB_NAME:'divinecode_stage',DIVINE_STAGE_DB_USER:'divinecode_stage_user',DIVINE_STAGE_DATABASE_URL:'postgresql://divinecode_stage_user:password@dpg-abc123-a:5432/divinecode_stage'};
  test('only a dedicated private Render stage database is accepted',()=>{
    expect(stageDatabaseUrl(valid)).toBe(valid.DIVINE_STAGE_DATABASE_URL);
    for(const override of [{DIVINE_QUEUE_STAGE_HOST:'false'},{RENDER_SERVICE_NAME:'divinecode'},
     {DIVINE_STAGE_DATABASE_URL:'postgresql://divinecode_stage_user:password@dpg-abc123-a:5432/divinecode'},
     {DIVINE_STAGE_DB_NAME:'unrelated'},
     {DIVINE_STAGE_DATABASE_URL:'postgresql://divinecode_stage_user:password@ep-foo.neon.tech/divinecode_stage'},
     {DIVINE_STAGE_DATABASE_URL:'postgresql://divinecode_stage_user:password@dpg-abc123-a:5432/divinecode_stage?schema=other'}]){
      expect(()=>stageDatabaseUrl({...valid,...override})).toThrow();
    }
  });
});

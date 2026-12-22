-- salman-al-farisi: the weak report and the recorded gap, added after the entry.
--
-- The search for the truth is the story Salman is known for and it is not in the stored
-- collections, so it is written into not_recorded rather than narrated. Its best-known telling is
-- in Musnad Ahmad; our Ahmad is 180 rows and does not carry it.
--
-- جامع الترمذي ١٥٤٨ is in the table and the table grades it ضعيف on three gradings, with the
-- irsal named in Tirmidhi's own colophon. It is recorded as a weak report, not as a station: the
-- section had no graded weak report at all, and a famous story that does not meet the bar is
-- exactly what weak_reports exists to hold.
--
-- No station is added or removed here; the three stations from 20261221186000 stand as written.

begin;

-- A migration that updates a row by slug does nothing, and reports success, if the row is not
-- there. Fail loudly instead.
do $$
begin
  if not exists (select 1 from public.companions where slug = 'salman-al-farisi') then
    raise exception 'companion row salman-al-farisi is missing: insert the companion before applying its narrative corpus';
  end if;
end $$;

update public.companions
set bio_ar = $bio$سلمان الفارسي رضي الله عنه، من رام هرمز، تداولته الأيدي مملوكًا حتى وصل المدينة، ثم صار من أهل العلم والرأي، آخى النبي ﷺ بينه وبين أبي الدرداء، وقال له النبي ﷺ «صدق سلمان». ولم تُسند قصة بحثه عن الحق في المجموعات المخزّنة في الموقع، فهي مذكورة في بند ما لم يُسجَّل من هذا المدخل لا في محطاته. وهذا المدخل يروي ما ثبت من محطاته في الصحيح بإحالته.$bio$,
    metadata = coalesce(metadata, '{}'::jsonb) || $meta${
  "narrative": {
    "covers": "محطات سلمان الثابتة في الصحيح: نسبه ومساره في الملك، ومؤاخاة النبي ﷺ بينه وبين أبي الدرداء، وقوله «صدق سلمان». ولا يغطي قصة بحثه عن الحق لأنها ليست في المجموعات المخزّنة.",
    "weak_reports": [
      {
        "report": "أن جيشًا من جيوش المسلمين كان أميره سلمان الفارسي، فحاصروا حصنًا من حصون فارس، فقالوا: ألا ننهد إليهم؟ فقال: دعوني أدعهم كما سمعت رسول الله ﷺ يدعوهم، فأتاهم فعرض عليهم الإسلام أو الجزية أو المنابذة، وكلّمهم بالفارسية، فأبَوا، فدعاهم ثلاثًا ثم قال: انهدوا، ففتح الله الحصن.",
        "grading": "ضعيف",
        "graded_by": [
          "أحمد محمد شاكر",
          "الألباني",
          "زبير علي زئي"
        ],
        "source": "جامع الترمذي، حديث ١٥٤٨",
        "note": "والضعف في الإسناد لا في المتن وحده: مداره على عطاء بن السائب وأبي البختري، وقال الترمذي في الحديث نفسه: «أبو البختري لم يدرك سلمان، لأنه لم يدرك عليًّا، وسلمان مات قبل علي». فالانقطاع مقرَّر في المصدر لا مستخرجًا من خارجه، والحديث في جدول الموقع بهذا التقييم نفسه: ثلاثة مصنّفين ضعّفوه.",
        "would_have_added": "لو صحّ لكان أول محطة تُظهر سلمان قائدًا لا صحابيًّا فقط: رجلًا يقود جيشًا في بلاد فارس فيطبّق في أعدائه من قومه السنّة التي سمعها من النبي ﷺ، ويعرض الإسلام قبل القتال ويؤخّر الهجوم ثلاثة أيام. وهذه هي المحطة التي تنقص المدخل، وقد نقصت لأن الطريق إليها ضعيف لا لأنها قليلة الشأن."
      }
    ],
    "not_recorded": [
      "قصة بحثه عن الحق: خروجه من فارس، والنصارى الذين لقيهم، والراهب الذي دلّه، والظلم الذي لحقه في الطريق. ليست في المجموعات المخزّنة في الموقع. وأشهر رواياتها في مسند أحمد، ومسند أحمد في جدول الموقع ١٨٠ حديثًا فقط، وليست هذه القصة فيها. ولا تُروى هنا بلا إسناد."
    ],
    "editorial_notes": "أول خبر ضعيف مصنَّف في قسم الصحابة: أُدرج ليُقرأ، لا ليُروى. والفرق بين المحطة والخبر الضعيف هو الفرق بين ما يُنسب إلى الصحابي بلا تحفّظ وما يُنسب إليه مع التقييم، والمدخل يريد أن يُعلّم القارئ أن الخبر قد يشتهر ويبقى ضعيفًا، وأن التقييم له أصحاب يُسمّون."
  }
}$meta$::jsonb,
    updated_at = now()
where slug = 'salman-al-farisi';

commit;

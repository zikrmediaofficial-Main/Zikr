import subprocess, sys, os, shutil, tempfile
from lib import *
import scenes

PREVIEW = os.path.join(tempfile.gettempdir(), 'promo-preview')

TRANS = 0.45

def plan_overview():
    return [
        (lambda t, d: scenes.hook(t, d, 'كل حاجة محتاجها في يومك،', 'في مكان واحد.',
                                  ['مصحف', 'تفسير', 'أذكار', 'حديث', 'أطفال'], 'reading-1024.png', 'green'), 4.2),
        (lambda t, d: scenes.ui(t, d, 'home.png', 'من أول ما تفتح',
                                'كل الأقسام قدامك، وبحث واحد يوصّلك'), 3.8),
        (lambda t, d: scenes.features(t, d, 'وكل ده في مكان واحد', [
            'مصحف كامل بالترتيل والتفسير',
            'أذكار وأدعية بعدّاد يكمّل معاك',
            'عالم للأطفال بالقصص والألعاب']), 3.8),
        (lambda t, d: scenes.ui(t, d, 'mushaf-page.png', 'المصحف الشريف',
                                '٦٠٤ صفحة بخط واضح، وتفسير مع كل آية'), 3.8),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'companion-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة الفاتحة'), 5.0),
    ]

def plan_mushaf():
    return [
        (lambda t, d: scenes.verse(t, d, 'ٱلرَّحْمَـٰنُ ۞ عَلَّمَ ٱلْقُرْءَانَ', 'سورة الرحمن، الآيتان ١ و٢',
                                   'worship-1024.png'), 4.4),
        (lambda t, d: scenes.ui(t, d, 'mushaf-page.png', 'المصحف الشريف',
                                'اقرأ، وانتقل إلى التفسير والتلاوة'), 5.2),
        (lambda t, d: scenes.features(t, d, 'كتاب الله كاملًا', [
            '١١٤ سورة، و٦٢٣٦ آية',
            'ابحث في نص المصحف',
            'كمّل من حيث وقفت']), 3.8),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'reading-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة الرحمن'), 5.0),
    ]

def plan_kids():
    return [
        (lambda t, d: scenes.hook(t, d, 'علّم ولادك حب القرآن،', 'باللعب مش بالملل.',
                                  ['قصص', 'أذكار', 'ألعاب'], 'kids-1024.png', 'cream'), 4.0),
        (lambda t, d: scenes.ui(t, d, 'kids.png', 'عالم الأطفال',
                                'قصص وأذكار وألعاب آمنة، دون مقارنة بين الأطفال'), 4.2),
        (lambda t, d: scenes.ui(t, d, 'games.png', 'ألعاب الأطفال',
                                'المستوى والنجوم، وتقدم محفوظ دون مقارنة'), 3.6),
        (lambda t, d: scenes.end(t, d, 'عالم الأطفال في منصة ذكر', 'kids-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة الكوثر'), 5.0),
    ]


def plan_tafsir():
    return [
        (lambda t, d: scenes.verse(t, d, 'تَنزِيلُ ٱلْكِتَـٰبِ مِنَ ٱللَّهِ ٱلْعَزِيزِ ٱلْحَكِيمِ',
                                   'سورة الزمر، الآية ١', 'worship-1024.png'), 4.4),
        (lambda t, d: scenes.ui(t, d, 'tafsir.png', 'التفسير الميسّر',
                                'التفسير شرح لمعاني الآيات وسياقاتها'), 4.6),
        (lambda t, d: scenes.features(t, d, 'آية آية، كلمة كلمة', [
            'معاني الآيات وسياقاتها، لا نص بديل عنها',
            'المصادر المتاحة فعليًا في قاعدة بيانات ذِكر',
            'من المصحف إلى الآية إلى تفسيرها']), 3.8),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'reading-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة الزمر'), 5.0),
    ]

def plan_adhkar():
    return [
        (lambda t, d: scenes.hook(t, d, 'أذكارك اليومية،', 'في مكان واحد.',
                                  ['صباح', 'مساء', 'نوم'], 'remembering-1024.png', 'green'), 4.0),
        (lambda t, d: scenes.ui(t, d, 'adhkar.png', 'الأذكار والأدعية',
                                'عدّاد يكمّل معاك، وتذكير في وقته'), 6.3),
        (lambda t, d: scenes.features(t, d, 'من غير ما تنسى', [
            'أذكار الصباح والمساء',
            'عدّاد لكل ذكر، بيفضل فاكر مكانه',
            'تذكير في وقته']), 3.6),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'remembering-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة الناس'), 5.0),
    ]

def plan_hadith():
    return [
        (lambda t, d: scenes.ui(t, d, 'hadith.png', 'الأحاديث النبوية',
                                'أحاديث مشهورة بمصدرها ودرجتها'), 7.8),
        (lambda t, d: scenes.features(t, d, 'تعرف الصحيح من غيره', [
            'أحاديث مشروحة بمعناها',
            'درجة الحديث: صحيح أو ضعيف',
            'بحث في كتب السنة']), 3.8),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'companion-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة الأحزاب'), 5.0),
    ]

def plan_videos():
    return [
        (lambda t, d: scenes.hook(t, d, 'شوف فيديوهاتنا،', 'وتابعنا من أي مكان.',
                                  ['يوتيوب', 'فيسبوك', 'فيديوهات جديدة'], 'listening-1024.png', 'green'), 4.0),
        (lambda t, d: scenes.ui(t, d, 'videos.png', 'فيديوهات ذكر',
                                'أحدث الفيديوهات والقنوات الرسمية في مكان واحد'), 4.4),
        (lambda t, d: scenes.features(t, d, 'من غير ما تدوّر', [
            'فيديوهات جديدة أول بأول',
            'قنوات رسمية على يوتيوب وفيسبوك',
            'كل الروابط من مكان واحد']), 3.6),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'listening-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة العصر'), 5.0),
    ]

def plan_articles():
    return [
        (lambda t, d: scenes.verse(t, d, 'ٱقْرَأْ بِٱسْمِ رَبِّكَ ٱلَّذِى خَلَقَ',
                                   'سورة العلق، الآية ١', 'reading-1024.png'), 4.4),
        (lambda t, d: scenes.ui(t, d, 'article-page.png', 'المقالات الإسلامية',
                                'مقالات محررة ومراجعة، بلا حشو'), 4.6),
        (lambda t, d: scenes.features(t, d, 'اقرأ على مهلك', [
            'تزكية وسيرة',
            'فقه وعبادات بلغة سهلة',
            'مراجعة وتحرير قبل النشر']), 3.8),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'reading-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة العلق'), 5.0),
    ]

def plan_app():
    return [
        (lambda t, d: scenes.hook(t, d, 'ذكر معاك،', 'في كل مكان.',
                                  ['مواقيت الصلاة', 'وردك اليومي', 'التسبيح'],
                                  'companion-1024.png', 'cream'), 4.0),
        (lambda t, d: scenes.ui(t, d, 'home.png', 'ذكر على هاتفك',
                                'نفس المكتبة، في جيبك، في أي وقت'), 6.3),
        (lambda t, d: scenes.features(t, d, 'كل ده على هاتفك', [
            'الصلاة القادمة لمحافظتك',
            'وردك اليومي، وجزء قصير كل يوم',
            'التسبيح والقبلة والمحفوظات']), 3.6),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'companion-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة الإخلاص'), 5.0),
    ]

def plan_ramadan():
    return [
        (lambda t, d: scenes.verse(t, d, 'إِنَّآ أَنزَلْنَـٰهُ فِى لَيْلَةِ ٱلْقَدْرِ',
                                   'سورة القدر، الآية ١', 'worship-1024.png'), 4.4),
        (lambda t, d: scenes.hook(t, d, 'رمضان معاك،', 'من أول الشهر لآخره.',
                                  ['عدّاد', 'خطة ختمة', 'إذاعة'], 'worship-1024.png', 'green'), 4.0),
        (lambda t, d: scenes.ui(t, d, 'ramadan.png', 'رمضان في ذكر',
                                'عدّاد المواقيت لمحافظتك، مش للقاهرة'), 4.6),
        (lambda t, d: scenes.ui(t, d, 'ramadan-plan.png', 'خطة ختم القرآن',
                                '٣٠ جزء، وتقدمك محفوظ، واليوم اللي يفوتك يتحسب تعويض'), 4.6),
        (lambda t, d: scenes.end(t, d, 'للقراءة والذكر والعمل', 'worship-1024.png',
                                 credit='تلاوة عاقب عزيز، سورة القدر'), 5.0),
    ]

PLANS = {'overview': plan_overview, 'mushaf': plan_mushaf, 'kids': plan_kids,
         'tafsir': plan_tafsir, 'adhkar': plan_adhkar, 'hadith': plan_hadith,
         'videos': plan_videos, 'articles': plan_articles, 'app': plan_app, 'ramadan': plan_ramadan}

TOTALS = {}
def totals():
    out = {}
    for k, f in PLANS.items():
        out[k] = round(sum(d for _, d in f()), 2)
    return out


def build(name, out, previews=()):
    sc = PLANS[name]()
    starts, acc = [], 0.0
    for fn, dur in sc:
        starts.append(acc)
        acc += dur
    total = acc
    os.makedirs(PREVIEW, exist_ok=True)
    if previews:
        for pt in previews:
            i = max(j for j in range(len(sc)) if starts[j] <= pt)
            img = sc[i][0](pt - starts[i], sc[i][1])
            img.convert('RGB').save(os.path.join(PREVIEW, f'{name}-{pt:.1f}.png'))
        return None
    cmd = ['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
           '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-an',
           '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
           '-profile:v', 'high', '-level', '4.0', '-movflags', '+faststart', out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    n = int(round(total * FPS))
    for fi in range(n):
        t = fi / FPS
        i = max(j for j in range(len(sc)) if starts[j] <= t)
        img = sc[i][0](t - starts[i], sc[i][1])
        a = t - starts[i]
        if i > 0 and a < TRANS:
            # Dip to a flat ground between scenes. The outgoing scene fades to
            # its OWN background and the incoming one rises from ITS OWN, with a
            # colour shift between the two grounds in the middle. This is a
            # design constraint, not a style choice: fading the outgoing frame
            # toward the INCOMING scene's background (the first attempt) makes
            # the outgoing type land on the wrong ground at a few percent, which
            # is the ghost that reads as a double exposure. Fading to its own
            # ground cannot produce that frame at all.
            prev = sc[i - 1][0](min(sc[i - 1][1], starts[i] - starts[i - 1] + a), sc[i - 1][1])
            prev = prev.convert('RGB')
            nxt = img.convert('RGB')
            flat_prev = Image.new('RGB', nxt.size, prev.getpixel((6, 6)))
            flat_next = Image.new('RGB', nxt.size, nxt.getpixel((6, 6)))
            sm = lambda x: x * x * (3 - 2 * x)
            p_ = a / TRANS
            if p_ < 0.45:
                img = Image.blend(prev, flat_prev, sm(min(1.0, p_ / 0.45)))
            elif p_ < 0.55:
                img = Image.blend(flat_prev, flat_next, (p_ - 0.45) / 0.10)
            else:
                img = Image.blend(flat_next, nxt, sm(min(1.0, (p_ - 0.55) / 0.45)))
        p.stdin.write(img.convert('RGB').tobytes())
    p.stdin.close()
    p.wait()
    return out

if __name__ == '__main__':
    args = sys.argv[1:]
    if args[0] == 'preview':
        for nm, pts in [('overview', [1.0, 6.0, 10.0, 14.0, 17.5]),
                        ('mushaf', [1.5, 7.0, 11.5, 15.5]),
                        ('kids', [1.5, 6.0, 10.0, 14.5])]:
            build(nm, None, previews=pts)
        print('previews done')
    else:
        # Render into a temp path and move only on success: a killed render must never
        # truncate a delivered file (it did once, at 10:27 on 15 Dec).
        names = args[1:] or ['overview', 'mushaf', 'kids']
        out = os.environ.get('PROMO_OUT_DIR') or os.path.join(REPO, 'public', 'promos')
        os.makedirs(out, exist_ok=True)
        work = tempfile.mkdtemp(prefix='promo-render-')
        try:
            for nm in names:
                tmp = os.path.join(work, f'zikr-promo-{nm}.mp4')
                build(nm, tmp)
                final = os.path.join(out, f'zikr-promo-{nm}.mp4')
                os.replace(tmp, final)
                print(final, os.path.getsize(final))
        finally:
            shutil.rmtree(work, ignore_errors=True)

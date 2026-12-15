p = "scripts/tests/kids-content-visibility.test.ts"
s = open(p).read()
NOTE = ('// The detail surface is the route file plus the client component it renders; the client moved\n'
        '// out of page.tsx into kids-detail-client.tsx on 2026-12-15 and the detail logic moved with it.\n')
NL = "\n"
def surface():
    return ('[' + NL +
            '  readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8"),' + NL +
            '  readFileSync("src/app/(ar)/kids/[slug]/kids-detail-client.tsx", "utf8"),' + NL +
            '].join("' + NL + '")')
reps = [
 ('const kidsDetailPage = readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8");' + NL,
  NOTE + 'const kidsDetailPage = ' + surface() + ';' + NL),
 ('const kidsDetailOfflineSource = readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8");' + NL,
  'const kidsDetailOfflineSource = ' + surface() + ';' + NL),
]
for old, new in reps:
    assert old in s, old[:50]
    s = s.replace(old, new, 1)
open(p, "w").write(s)
print("ok")

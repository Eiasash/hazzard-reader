"""Build official IMA source collections and existing topic fallbacks."""
from pathlib import Path
from collections import Counter
import json
import re
from mcq_topics import chapter_topics, membership

ROOT = Path(__file__).resolve().parents[1]
FALLBACKS = ('99', '104', '105', '108')
# Practice items that test the supplied Lin (NEJM 2024) hearing-loss article but carry no suppliedArticle
# field (listed in collections.json since v383; P005 rescue in js/mcq.js). A rebuild must keep them.
SUPPLIED_PRACTICE = ['mcq-2d2136158de144580f0bb96e', 'mcq-55281d9a845c3589d652473b', 'mcq-a41137559e41d3ccae4315c6',
                     'mcq-63b30df3a4d8c5a2eff5cde9', 'mcq-d6028ebbd88ff40f89a76314', 'mcq-24929347c42da5c18dc20d1b']
def build(root=ROOT):
    data = root / 'data/mcq'
    bank = json.loads((data/'all.json').read_text(encoding='utf-8'))
    topics = json.loads((data/'topics.json').read_text(encoding='utf-8'))
    index = json.loads((data/'index.json').read_text(encoding='utf-8'))
    matches = [{'id':q['id'],'sourceIndex':q['sourceIndex'],'sitting':q['t'],'question':q['examNumber'],'type':q['sourceType'],'reference':q['ref'],'source':q['referenceSource']} for q in bank if q.get('israeliSystem')]
    ids = list(dict.fromkeys(q['id'] for q in matches))
    catalog = {'israeliSystem': {'enabled':len(ids)>=3,'ids':ids}, 'suppliedArticles':{'enabled':True,'ids':[q['id'] for q in bank if q.get('suppliedArticle')]+[i for i in SUPPLIED_PRACTICE if not any(q['id']==i and q.get('suppliedArticle') for q in bank)]}, 'topicFallbacks':{}}
    law_items = {q['id']: q for q in bank if q['kind'] == 'past'
                 and (set(membership(q)) & {30, 31, 32, 33, 34} or q['id'] in ids)}
    catalog['israeliLawEthics'] = {'enabled': True, 'ids': list(law_items),
                                'sittings': dict(sorted(Counter(q['t'] for q in law_items.values()).items()))}
    mapping = chapter_topics(root)
    for chapter in FALLBACKS:
        topic = mapping[chapter]['topic']
        items = sorted((q for q in bank if topic in membership(q) and not q.get('retired')), key=lambda q:(q['kind']!='past',q['sourceIndex']))
        counts = Counter(q['kind'] for q in items)
        index[chapter].update(past=counts['past'],practice=counts['practice'],topicFallback=topic)
        catalog['topicFallbacks'][chapter]={'topic':topic,'name':topics[topic], 'past':counts['past'],'practice':counts['practice']}
    report={'rule':'Rendered IMA reference lists: law, MoH procedure/circular, statistical yearbook/Brookdale. X rows resolved from rendered question paper. No keyword classifier.',
            'count':len(ids),'matches':matches,'topicFallbacks':catalog['topicFallbacks']}
    (data/'collections.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
    (data/'israeli-system-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
    (data/'index.json').write_text(json.dumps(index,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
    return report


if __name__=='__main__':
    report=build()
    print('Israeli law & system:',report['count'])
    print('Bank indices:',[x['sourceIndex'] for x in report['matches']])

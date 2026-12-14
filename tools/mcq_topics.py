"""Shared chapter topic assignment and reviewed lab-table annotations."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def membership(question):
    return list(dict.fromkeys([question['topic'], *question.get('topics', [])]))


def chapter_topics(root=ROOT):
    return json.loads((Path(root) / 'data/mcq/chapter-topics.json').read_text(encoding='utf-8'))


def rule_for(question, mapping):
    return mapping[str(question.get('chapter') or 'unassigned')]


def assign_topics(question, mapping):
    """Keep a specific valid assignment, otherwise use the filed chapter's default."""
    if question.get('retired'):
        return question
    rule = rule_for(question, mapping)
    if question.get('topic') not in rule['allowed']:
        question['topic'] = rule['topic']
    if 'topics' in question:
        question['topics'] = [t for t in membership(question)
                              if t != question['topic'] and t in rule['allowed']]
    return question


def extend_topics(source_topics, root=ROOT):
    existing = json.loads((root / 'data/mcq/topics.json').read_text(encoding='utf-8'))
    if existing[:len(source_topics)] != source_topics:
        raise ValueError('Source topics changed existing indexes; reconcile without renumbering')
    return existing


def annotate(items, root=ROOT):
    mapping = chapter_topics(root)
    display_path = root / 'data/mcq/lab-tables.json'
    displays = json.loads(display_path.read_text(encoding='utf-8')) if display_path.exists() else {}
    for q in items:
        assign_topics(q, mapping)
        display = displays.get(q['id'])
        if display:
            span = display['labTable']['span']
            if not span or q['q'].count(span) != 1:
                raise ValueError('Reviewed lab span changed: ' + q['id'])
            q['labTable'] = display['labTable']
    return items

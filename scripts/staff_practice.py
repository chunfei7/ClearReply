"""Independent main-workstation practice; logs never written to evaluation."""
import threading
from practice import fixture
import backend
_lock = threading.Lock()

def display_dataset():
    cases = []
    for scenario, label in [('delivery', 'Practice delivery'), ('au_product', 'Practice product')]:
        case = fixture(scenario)['cases'][0]
        case.update(buyer=label, scene='Independent practice', subscene=label, warnings=['Fictional practice only. Analysis uses paid Qwen calls. No official evaluation.'])
        for group, sheet in [('messages', 'Practice chat'), ('orders', 'Practice order')]:
            for i, record in enumerate(case[group], 1):
                record.update(_sheet=sheet, _row=i)
        case['messages'][0]['店铺'] = 'Practice store'
        cases.append(case)
    return {'cases': cases, 'report': {'sourceName': 'Independent practice fixture', 'sessions': 2, 'messages': sum(len(c['messages']) for c in cases), 'missingAttachments': 0, 'demos': [{'id': c['id'], 'label': c['buyer']} for c in cases]}}

SCENARIOS = {'PRACTICE_ONLY_DELIVERY_01': 'delivery', 'PRACTICE_AU_PRODUCT_01': 'au_product'}

def _inputs(case_id):
    if case_id not in SCENARIOS:
        raise ValueError('Unknown staff practice case')
    data = fixture(SCENARIOS[case_id])
    return data, data['cases'][0]['messages'][-1]['message_id']

def analyse(case_id, reuse='off'):
    data, cutoff = _inputs(case_id)
    def fresh():
        if not _lock.acquire(blocking=False):
            raise RuntimeError('Staff practice is already running')
        try:
            return backend.analyse_case(case_id, cutoff, 'text', dataset=data,
                trace_directory=backend.ROOT/'staff-practice-runs', review_enabled=backend.WEBSITE_REVIEW)
        finally:
            _lock.release()
    if reuse == 'off':
        return fresh()
    import result_reuse
    return result_reuse.run(case_id, cutoff, 'text', False, data, fresh, reuse, review_enabled=backend.WEBSITE_REVIEW)

def saved(case_id):
    """Free lookup of an unchanged earlier practice result; never calls the model."""
    import result_reuse
    data, cutoff = _inputs(case_id)
    return result_reuse.saved(case_id, cutoff, 'text', False, data, review_enabled=backend.WEBSITE_REVIEW)

const express = require('express');
const router  = express.Router({ mergeParams:true });
const { tripQueries, expenseQueries, buildTripPayload } = require('../db');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const VALID = ['group','advance','transfer'];

router.get('/', (req,res) => {
  try {
    if (!tripQueries.findById(req.params.id)) return res.status(404).json({ ok:false, error:'Trip not found' });
    const payload = buildTripPayload(req.params.id);
    res.json({ ok:true, data: payload.expenses });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

router.post('/', (req,res) => {
  try {
    const tripId = req.params.id;
    if (!tripQueries.findById(tripId)) return res.status(404).json({ ok:false, error:'Trip not found' });
    const { type='group', desc, amount=0, paidBy, to='' } = req.body;
    if (!desc?.trim())    return res.status(400).json({ ok:false, error:'Description required' });
    if (!paidBy?.trim())  return res.status(400).json({ ok:false, error:'paidBy required' });
    if (!VALID.includes(type)) return res.status(400).json({ ok:false, error:'Invalid type' });
    if (type==='transfer' && (!amount||Number(amount)<=0)) return res.status(400).json({ ok:false, error:'Transfer amount required' });
    const id = uid();
    expenseQueries.create({ id, tripId, type, desc:desc.trim(), amount:Number(amount)||0, paidBy:paidBy.trim(), toMember:to?.trim()||null });
    res.status(201).json({ ok:true, data:buildTripPayload(tripId) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

router.put('/:eid', (req,res) => {
  try {
    const { id:tripId, eid } = req.params;
    if (!tripQueries.findById(tripId)) return res.status(404).json({ ok:false, error:'Trip not found' });
    if (!expenseQueries.findById(eid,tripId)) return res.status(404).json({ ok:false, error:'Expense not found' });
    const { type='group', desc, amount=0, paidBy, to='' } = req.body;
    if (!desc?.trim())   return res.status(400).json({ ok:false, error:'Description required' });
    if (!paidBy?.trim()) return res.status(400).json({ ok:false, error:'paidBy required' });
    expenseQueries.update({ id:eid, tripId, type, desc:desc.trim(), amount:Number(amount)||0, paidBy:paidBy.trim(), toMember:to?.trim()||null });
    res.json({ ok:true, data:buildTripPayload(tripId) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

router.delete('/:eid', (req,res) => {
  try {
    const { id:tripId, eid } = req.params;
    if (!tripQueries.findById(tripId)) return res.status(404).json({ ok:false, error:'Trip not found' });
    if (!expenseQueries.findById(eid,tripId)) return res.status(404).json({ ok:false, error:'Expense not found' });
    expenseQueries.delete(eid, tripId);
    res.json({ ok:true, data:buildTripPayload(tripId) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

module.exports = router;

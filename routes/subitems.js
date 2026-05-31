const express = require('express');
const router  = express.Router({ mergeParams:true });
const { tripQueries, expenseQueries, subItemQueries, buildTripPayload } = require('../db');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);

// GET all sub-items for an expense
router.get('/', (req,res) => {
  try {
    const { id:tripId, eid } = req.params;
    if (!tripQueries.findById(tripId))        return res.status(404).json({ ok:false, error:'Trip not found' });
    if (!expenseQueries.findById(eid,tripId)) return res.status(404).json({ ok:false, error:'Expense not found' });
    res.json({ ok:true, data: subItemQueries.forExpense(eid) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

// POST — create sub-item
router.post('/', (req,res) => {
  try {
    const { id:tripId, eid } = req.params;
    if (!tripQueries.findById(tripId))        return res.status(404).json({ ok:false, error:'Trip not found' });
    if (!expenseQueries.findById(eid,tripId)) return res.status(404).json({ ok:false, error:'Expense not found' });

    const { desc, amount, splitWith='ALL', position=0 } = req.body;
    if (!desc?.trim())              return res.status(400).json({ ok:false, error:'Description required' });
    if (!amount || Number(amount)<=0) return res.status(400).json({ ok:false, error:'Amount must be positive' });

    const id = uid();
    subItemQueries.create({ id, expenseId:eid, desc:desc.trim(), amount:Number(amount), splitWith, position });
    res.status(201).json({ ok:true, data:buildTripPayload(tripId) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

// PUT — update sub-item
router.put('/:sid', (req,res) => {
  try {
    const { id:tripId, eid, sid } = req.params;
    if (!tripQueries.findById(tripId))          return res.status(404).json({ ok:false, error:'Trip not found' });
    if (!expenseQueries.findById(eid,tripId))   return res.status(404).json({ ok:false, error:'Expense not found' });
    if (!subItemQueries.findById(sid,eid))      return res.status(404).json({ ok:false, error:'Sub-item not found' });

    const { desc, amount, splitWith='ALL' } = req.body;
    if (!desc?.trim())               return res.status(400).json({ ok:false, error:'Description required' });
    if (!amount || Number(amount)<=0) return res.status(400).json({ ok:false, error:'Amount must be positive' });

    subItemQueries.update({ id:sid, expenseId:eid, desc:desc.trim(), amount:Number(amount), splitWith });
    res.json({ ok:true, data:buildTripPayload(tripId) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

// DELETE — remove sub-item
router.delete('/:sid', (req,res) => {
  try {
    const { id:tripId, eid, sid } = req.params;
    if (!tripQueries.findById(tripId))        return res.status(404).json({ ok:false, error:'Trip not found' });
    if (!expenseQueries.findById(eid,tripId)) return res.status(404).json({ ok:false, error:'Expense not found' });
    if (!subItemQueries.findById(sid,eid))    return res.status(404).json({ ok:false, error:'Sub-item not found' });

    subItemQueries.delete(sid, eid);
    res.json({ ok:true, data:buildTripPayload(tripId) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

module.exports = router;

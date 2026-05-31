const express = require('express');
const router  = express.Router();
const { tripQueries, memberQueries, buildTripPayload } = require('../db');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);

router.get('/', (req, res) => {
  try { res.json({ ok:true, data: tripQueries.list() }); }
  catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

router.get('/:id', (req, res) => {
  try {
    const t = buildTripPayload(req.params.id);
    if (!t) return res.status(404).json({ ok:false, error:'Trip not found' });
    res.json({ ok:true, data:t });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

router.post('/', (req, res) => {
  try {
    const { title, dateFrom='', dateTo='', members=[] } = req.body;
    if (!title?.trim()) return res.status(400).json({ ok:false, error:'Title required' });
    if (!members.length) return res.status(400).json({ ok:false, error:'At least one member required' });
    const id = uid();
    tripQueries.create({ id, title:title.trim(), dateFrom, dateTo });
    memberQueries.replaceAll(id, members);
    res.status(201).json({ ok:true, data:buildTripPayload(id) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

router.put('/:id', (req, res) => {
  try {
    const { id } = req.params;
    if (!tripQueries.findById(id)) return res.status(404).json({ ok:false, error:'Trip not found' });
    const { title, dateFrom='', dateTo='', members } = req.body;
    if (!title?.trim()) return res.status(400).json({ ok:false, error:'Title required' });
    tripQueries.update({ id, title:title.trim(), dateFrom, dateTo });
    if (Array.isArray(members)) memberQueries.replaceAll(id, members);
    res.json({ ok:true, data:buildTripPayload(id) });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

router.delete('/:id', (req, res) => {
  try {
    if (!tripQueries.findById(req.params.id)) return res.status(404).json({ ok:false, error:'Trip not found' });
    tripQueries.delete(req.params.id);
    res.json({ ok:true, message:'Trip deleted' });
  } catch(e) { res.status(500).json({ ok:false, error:e.message }); }
});

module.exports = router;

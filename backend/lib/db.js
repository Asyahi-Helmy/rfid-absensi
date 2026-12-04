const { createClient } = require('@supabase/supabase-js');
const supabase = createClient(process.env.SUPABASE_URL || 'http://localhost', process.env.SUPABASE_SERVICE_ROLE_KEY || 'missing', {
  auth: { persistSession: false },
});
const jakartaDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
module.exports = { supabase, jakartaDate };

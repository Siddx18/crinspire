import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://vusgvqmggsxdjptplfpo.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ1c2d2cW1nZ3N4ZGpwdHBsZnBvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ5Mjg3NjMsImV4cCI6MjA4MDUwNDc2M30.jpx_ENkuipoEx_KS2haOI-GOt13eF5cKFlnjyViixO0';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
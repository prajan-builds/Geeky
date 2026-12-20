import { supabase } from './supabase';

/**
 * Cloud workspace helpers. The database RLS policies bind every row to auth.uid().
 * Call these only after a user has authenticated.
 */
export async function loadCloudWorkspace(userId: string) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('user_workspaces')
    .select('workspace, schema_version, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function saveCloudWorkspace(userId: string, workspace: Record<string, unknown>) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('user_workspaces')
    .upsert(
      { user_id: userId, workspace, schema_version: 2 },
      { onConflict: 'user_id' }
    )
    .select('updated_at')
    .single();

  if (error) throw error;
  return data;
}

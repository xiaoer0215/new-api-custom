export const maintenanceIssueLabels: Record<string, string> = {
  upstream_missing: 'Absent from last upstream detection',
  empty_channel: 'Channel has no models',
  missing_group: 'Channel has no group',
  no_route: 'No enabled route for model and group',
  missing_pricing: 'Model pricing is not configured',
  plugin_pricing_review: 'Review plugin billing configuration',
  invalid_mapping: 'Model mapping is invalid JSON',
  empty_mapping_target: 'Model mapping contains an empty name',
  mapping_cycle: 'Model mapping contains a cycle',
}

export const batchMappingConflictLabels: Record<string, string> = {
  invalid_mapping: 'Model mapping is invalid JSON',
  mapping_cycle: 'Model mapping contains a cycle',
  source_mapping_conflict:
    'Source channels map this model to different upstream names',
  target_mapping_conflict:
    'Target mapping conflicts or would change another published model',
}

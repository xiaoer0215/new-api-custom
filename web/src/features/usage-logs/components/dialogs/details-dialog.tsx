/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  Copy,
  Check,
  Route,
  Settings2,
  AlertTriangle,
  Headphones,
  Monitor,
  Cloud,
  ShieldCheck,
  UserCog,
  Info,
  LogIn,
  Workflow,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { DynamicPricingBreakdown } from '@/features/pricing/components/dynamic-pricing-breakdown'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { pluginUsageSchema } from '@/features/pricing/lib/plugin-pricing'
import { PolicyDecisionRecord } from '@/features/system-settings/request-policies/decision-record'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { formatLogQuota, formatTokens } from '@/lib/format'
import { translateServerText } from '@/lib/server-error-message'

import { AuditDetailFields } from '../../audit/components/audit-detail-fields'
import type { UsageLog } from '../../data/schema'
import { getUsageBillingPathLabel } from '../../lib/billing-path'
import {
  parseLogOther,
  getParamOverrideActionLabel,
  parseAuditLine,
  decodeBillingExprB64,
  getRecordedCacheMode,
  hasAnyCacheTokens,
  isViolationFeeLog,
  renderAuditContent,
  renderLogContent,
  renderLegacyTopupContent,
} from '../../lib/format'
import { buildQuotaAuditOperation } from '../../lib/quota-audit-operation'
import { USAGE_BILLING_PATH, type LogOtherData } from '../../types'
import { ResponseModelDetails } from '../model-badge'
import { PluginAuthorLink } from '../plugin-author-link'
import {
  RequestPluginAdminSteps,
  RequestPluginRecord,
} from '../request-plugin-record'
import { useLogValuesVisible } from '../usage-logs-provider'
import { DetailRow, DetailSection } from './log-detail-layout'
import { LogOverview } from './log-overview'
import { LogUsage } from './log-usage'

// Maps a channel-update changed-field token (as recorded by the backend audit)
// to its i18n label key for display in the audit details.
const CHANNEL_FIELD_LABELS: Record<string, string> = {
  status: 'Status',
  models: 'Models',
  group: 'Group',
  type: 'Type',
  base_url: 'Base URL',
  key: 'Key',
}

function isUsageBillingPathLocal(
  adminInfo: LogOtherData['admin_info']
): boolean {
  if (adminInfo?.usage_billing_path) {
    return adminInfo.usage_billing_path === USAGE_BILLING_PATH.LOCAL
  }
  return adminInfo?.local_count_tokens === true
}

function quotaSaturationKindLabel(
  kind: 'overflow' | 'underflow' | 'nan',
  t: (key: string) => string
): string {
  if (kind === 'overflow') return t('Overflow')
  if (kind === 'underflow') return t('Underflow')
  return t('Invalid (NaN)')
}

interface DetailsDialogProps {
  log: UsageLog
  isAdmin: boolean
  isRoot: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function DetailsDialog(props: DetailsDialogProps) {
  const { t } = useTranslation()
  const { copiedText, copyToClipboard } = useCopyToClipboard({ notify: false })
  const other = parseLogOther(props.log.other)
  const stream = other?.stream_status
  const interrupted =
    stream?.response_status && stream.response_status !== 'completed'
  const responseTone = interrupted ? 'warning' : 'neutral'
  const sensitiveVisible = useLogValuesVisible()

  const isViolation = isViolationFeeLog(other)
  const isRefund = props.log.type === 6
  const isConsume = props.log.type === 2
  const isTopup = props.log.type === 1
  const isManage = props.log.type === 3
  const isSubscription = other?.billing_source === 'subscription'
  const isTieredBilling =
    isConsume &&
    !isViolation &&
    other?.billing_mode === 'tiered_expr' &&
    !!other?.expr_b64
  const pricingData = usePricingData(props.open && isTieredBilling)
  const billingUsageSchema = pluginUsageSchema(
    pricingData.models.find(
      (model) => model.model_name === props.log.model_name
    ),
    other?.admin_info?.task_plugin?.key
  )
  const hasAudioTokens = other?.ws || other?.audio
  const adminInfo = props.isAdmin ? other?.admin_info : undefined
  const events = Array.isArray(adminInfo?.request_policy)
    ? adminInfo.request_policy.filter(
        (event) =>
          typeof event?.decision?.reason === 'string' &&
          typeof event.decision.action === 'string' &&
          typeof event.decision.source === 'string' &&
          Number.isFinite(event.elapsed_ms)
      )
    : []
  const topupAuditFields =
    isTopup && props.isAdmin && adminInfo
      ? ([
          adminInfo.payment_method && {
            label: t('Order Payment Method'),
            value: adminInfo.payment_method,
          },
          adminInfo.callback_payment_method && {
            label: t('Callback Payment Method'),
            value: adminInfo.callback_payment_method,
          },
          adminInfo.caller_ip && {
            label: t('Callback Caller IP'),
            value: adminInfo.caller_ip,
          },
          adminInfo.server_ip && {
            label: t('Server IP'),
            value: adminInfo.server_ip,
          },
          adminInfo.node_name && {
            label: t('Node Name'),
            value: adminInfo.node_name,
          },
          adminInfo.version && {
            label: t('System Version'),
            value: adminInfo.version,
          },
        ].filter(Boolean) as Array<{ label: string; value: string }>)
      : []
  const showLegacyTopupWarning = isTopup && props.isAdmin && !adminInfo
  const showTopupAuditSection =
    isTopup &&
    props.isAdmin &&
    (topupAuditFields.length > 0 || showLegacyTopupWarning)
  const manageOperator = (() => {
    if (!isManage || !props.isAdmin || !adminInfo) return null
    const username = adminInfo.admin_username
    const id = adminInfo.admin_id
    const hasUsername = username != null && String(username).trim() !== ''
    const hasId = id != null && String(id).trim() !== ''
    if (!hasUsername && !hasId) return null
    if (hasUsername && hasId) return `${username} (ID: ${id})`
    if (hasUsername) return String(username)
    return `ID: ${id}`
  })()
  const authMethodLabel = (() => {
    if (!isManage || !props.isAdmin || !adminInfo?.auth_method) return ''
    if (adminInfo.auth_method === 'access_token') return t('Access Token')
    if (adminInfo.auth_method === 'session') return t('Session')
    return String(adminInfo.auth_method)
  })()

  // Top-up, audit, and login logs share the language-independent descriptor.
  const quotaOperation = isTopup
    ? buildQuotaAuditOperation(
        other?.op?.action ?? '',
        other?.op?.params ?? {},
        true,
        t
      )
    : null
  const operationText = renderAuditContent(other, t)
  const details =
    (isTopup || props.log.type === 6 ? operationText : null) ??
    renderLogContent(
      other,
      t,
      other?.compensation ? props.log.content : undefined
    ) ??
    renderLegacyTopupContent(props.log.content, t) ??
    props.log.content ??
    ''
  const auditRoute = isManage && props.isAdmin ? other?.audit_info : undefined
  // Channel update records which fields changed (stable field tokens); render
  // them with their localized labels for admins.
  const changedFieldTokens =
    isManage &&
    props.isAdmin &&
    Array.isArray(other?.op?.params?.changed_fields)
      ? (other.op.params.changed_fields as string[])
      : []
  const changedFieldsText = changedFieldTokens
    .map((field) => t(CHANNEL_FIELD_LABELS[field] ?? field))
    .join(', ')
  const showManageAuditSection =
    isManage && props.isAdmin && (operationText != null || auditRoute != null)

  // Login audit (type=7); visible to the log owner, not admin-only.
  const isLogin = props.log.type === 7
  const loginAuditFields = isLogin
    ? ([
        other?.login_method && {
          label: t('Login Method'),
          value: String(other.login_method),
        },
        props.log.ip && {
          label: t('IP Address'),
          value: props.log.ip,
        },
        other?.user_agent && {
          label: t('User Agent'),
          value: String(other.user_agent),
        },
      ].filter(Boolean) as Array<{ label: string; value: string }>)
    : []

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Log Details')}
      description={t('View the complete details for this log entry')}
      contentClassName='min-w-0 max-h-[min(92dvh,var(--dialog-available-height,92dvh))] overflow-hidden rounded-lg gap-0 p-0 sm:p-0 sm:max-w-[min(890px,calc(100vw-2rem))] [&>div.overscroll-contain]:mx-0 [&>[data-slot=dialog-close]]:top-3.5 [&>[data-slot=dialog-close]]:end-4'
      headerClassName='border-b px-5 py-4 pe-12'
      titleClassName='text-[17px] leading-7 font-semibold'
      descriptionClassName='sr-only'
      bodyClassName='p-0'
    >
      <div className='w-full min-w-0'>
        <LogOverview
          log={props.log}
          other={other}
          isAdmin={props.isAdmin}
          sensitiveVisible={sensitiveVisible}
        />
        {events.length > 0 && (
          <section className='grid min-w-0 gap-3 border-t px-4 py-4 sm:px-6'>
            <h3 className='flex items-center gap-2 font-semibold'>
              <Route aria-hidden className='text-primary size-4' />
              {t('Request path and retries')}
            </h3>
            <PolicyDecisionRecord layout='cards' events={events} />
          </section>
        )}
        {isDisplayableType(props.log.type) && (
          <LogUsage
            log={props.log}
            other={other ?? {}}
            isAdmin={props.isAdmin}
            showBilling={isConsume && !!other && !isViolation}
          />
        )}
        {isTieredBilling && other?.expr_b64 && (
          <section className='[&_th]:bg-muted/70 grid min-w-0 gap-2 px-4 pb-4 sm:px-6 [&_[data-slot=table-container]]:rounded-md [&_[data-slot=table-container]]:border'>
            {other.image_count !== undefined && (
              <DetailRow
                label={t('Billable image count')}
                value={other.image_count}
              />
            )}
            <DynamicPricingBreakdown
              modelName={props.log.model_name}
              recordedCacheMode={getRecordedCacheMode(other)}
              compact
              billingExpr={decodeBillingExprB64(other.expr_b64)}
              matchedTierLabel={other.matched_tier}
              matchedBillingUnit={other.billing_unit}
              matchedFixedPrice={other.fixed_price}
              requestRules={other.request_rules}
              hideCacheColumns={!hasAnyCacheTokens(other)}
              usageSchema={billingUsageSchema}
              usageFacts={other.usage_facts}
            />
          </section>
        )}
        <div className='grid min-w-0 gap-4 border-t px-4 py-4 empty:hidden sm:px-6'>
          {props.isAdmin && other?.admin_info?.quota_saturation && (
            <DetailSection
              icon={<AlertTriangle className='size-3.5' aria-hidden='true' />}
              label={t('Quota clamped')}
              variant='danger'
            >
              <p className='mb-1 text-xs wrap-break-word'>
                {t('Quota saturation protection triggered')}
              </p>
              <DetailRow
                label={t('Kind')}
                value={quotaSaturationKindLabel(
                  other.admin_info.quota_saturation.kind,
                  t
                )}
              />
              <DetailRow
                label={t('Original value')}
                value={String(other.admin_info.quota_saturation.original)}
                mono
              />
              <DetailRow
                label={t('Clamped to')}
                value={String(other.admin_info.quota_saturation.clamped)}
                mono
              />
              <DetailRow
                label={t('Operation')}
                value={other.admin_info.quota_saturation.op}
                mono
              />
            </DetailSection>
          )}

          {/* Reject reason (admin only) */}
          {props.isAdmin && adminInfo?.reject_reason && (
            <DetailSection
              icon={<AlertTriangle className='size-3.5' aria-hidden='true' />}
              label={t('Reject Reason')}
              variant='danger'
            >
              <p className='text-xs wrap-break-word'>
                {adminInfo.reject_reason}
              </p>
            </DetailSection>
          )}

          {/* Violation fee info */}
          {isViolation && other && (
            <DetailSection
              icon={<AlertTriangle className='size-3.5' aria-hidden='true' />}
              label={t('Violation Fee')}
              variant='danger'
            >
              {other.violation_fee_code && (
                <DetailRow
                  label={t('Violation Code')}
                  value={other.violation_fee_code}
                  mono
                />
              )}
              {other.violation_fee_marker && (
                <DetailRow
                  label={t('Violation Marker')}
                  value={other.violation_fee_marker}
                />
              )}
              <DetailRow
                label={t('Fee Amount')}
                value={formatLogQuota(other.fee_quota ?? props.log.quota)}
                mono
              />
            </DetailSection>
          )}

          {/* Refund details (type=6) */}
          {isRefund && other && (other.task_id || other.reason) && (
            <DetailSection label={t('Refund Details')}>
              {other.task_id && (
                <DetailRow label={t('Task ID')} value={other.task_id} mono />
              )}
              {other.reason && (
                <DetailRow
                  label={t('Reason')}
                  value={translateServerText(t, other.reason)}
                />
              )}
            </DetailSection>
          )}

          {props.isAdmin && adminInfo?.task_plugin ? (
            <DetailSection label={t('Task Plugin')}>
              <DetailRow
                label={t('Plugin key')}
                value={adminInfo.task_plugin.key}
                mono
              />
              <DetailRow label={t('Name')} value={adminInfo.task_plugin.name} />
              {adminInfo.task_plugin.version ? (
                <DetailRow
                  label={t('Version')}
                  value={adminInfo.task_plugin.version}
                  mono
                />
              ) : null}
              {adminInfo.task_plugin.author ? (
                <DetailRow
                  label={t('Plugin author')}
                  value={
                    <PluginAuthorLink
                      author={adminInfo.task_plugin.author}
                      showUrl
                    />
                  }
                />
              ) : null}
            </DetailSection>
          ) : null}

          {props.isAdmin && adminInfo?.request_plugins?.length ? (
            <DetailSection label={t('Request processing steps')}>
              <RequestPluginAdminSteps steps={adminInfo.request_plugins} />
            </DetailSection>
          ) : null}

          {props.isRoot && other?.root_info ? (
            <DetailSection label={t('Root Diagnostics')}>
              {other.root_info.task_plugin ? (
                <>
                  <DetailRow
                    label={t('API Version')}
                    value={String(other.root_info.task_plugin.api_version)}
                    mono
                  />
                  <DetailRow
                    label={t('Plugin Generation')}
                    value={String(other.root_info.task_plugin.generation)}
                    mono
                  />
                </>
              ) : null}
              {other.root_info.upstream_task_id ? (
                <DetailRow
                  label={t('Upstream Task ID')}
                  value={other.root_info.upstream_task_id}
                  mono
                />
              ) : null}
              {other.root_info.node_name ? (
                <DetailRow
                  label={t('Node Name')}
                  value={other.root_info.node_name}
                  mono
                />
              ) : null}
            </DetailSection>
          ) : null}

          {/* Top-up audit info (type=1, admin only) */}
          {showTopupAuditSection && (
            <DetailSection
              icon={<ShieldCheck className='size-3.5' aria-hidden='true' />}
              iconTone='success'
              label={t('Top-up Audit Info')}
            >
              {topupAuditFields.map((field) => (
                <DetailRow
                  key={field.label}
                  label={field.label}
                  value={field.value}
                  mono
                />
              ))}
              {showLegacyTopupWarning && (
                <div className='text-warning flex items-start gap-1.5 text-xs'>
                  <Info
                    className='mt-0.5 size-3.5 shrink-0'
                    aria-hidden='true'
                  />
                  <span>
                    {t(
                      'This historical record predates audit-info tracking and cannot be backfilled. The current instance already records server IP, callback IP, payment method, and system version for new top-ups going forward.'
                    )}
                  </span>
                </div>
              )}
            </DetailSection>
          )}

          {quotaOperation && (
            <DetailSection label={t('Quota adjustment details')}>
              <AuditDetailFields fields={quotaOperation.fields} />
            </DetailSection>
          )}

          {/* Manage operator (type=3, admin only) */}
          {manageOperator && (
            <DetailRow
              label={
                <span className='flex items-center gap-1.5'>
                  <UserCog
                    className='text-muted-foreground size-3.5'
                    aria-hidden='true'
                  />
                  {t('Operator Admin')}
                </span>
              }
              value={manageOperator}
              mono
            />
          )}

          {/* Operation audit info (type=3, admin only) */}
          {showManageAuditSection && (
            <DetailSection
              icon={<ShieldCheck className='size-3.5' aria-hidden='true' />}
              iconTone='info'
              label={t('Operation Audit Info')}
            >
              {operationText != null && (
                <DetailRow label={t('Operation')} value={operationText} />
              )}
              {authMethodLabel !== '' && (
                <DetailRow
                  label={t('Authentication Method')}
                  value={authMethodLabel}
                />
              )}
              {changedFieldsText !== '' && (
                <DetailRow
                  label={t('Changed Fields')}
                  value={changedFieldsText}
                />
              )}
              {auditRoute?.method && auditRoute?.route && (
                <DetailRow
                  label={t('Request')}
                  value={`${auditRoute.method} ${auditRoute.route}`}
                  mono
                />
              )}
              {auditRoute?.status != null && (
                <DetailRow
                  label={t('Result')}
                  value={
                    auditRoute.success
                      ? `${t('Success')} (${auditRoute.status})`
                      : `${t('Failed')} (${auditRoute.status})`
                  }
                  mono
                />
              )}
            </DetailSection>
          )}

          {/* Login audit info (type=7) */}
          {isLogin && loginAuditFields.length > 0 && (
            <DetailSection
              icon={<LogIn className='size-3.5' aria-hidden='true' />}
              iconTone='info'
              label={t('Login Info')}
            >
              {operationText != null && (
                <DetailRow label={t('Operation')} value={operationText} />
              )}
              {loginAuditFields.map((field) => (
                <DetailRow
                  key={field.label}
                  label={field.label}
                  value={field.value}
                  mono
                />
              ))}
            </DetailSection>
          )}

          {/* Audio/WebSocket token breakdown */}
          {hasAudioTokens && other && (
            <DetailSection
              icon={<Headphones className='size-3.5' aria-hidden='true' />}
              iconTone='chart-4'
              label={t('Audio Tokens')}
            >
              {other.audio_input != null && other.audio_input > 0 && (
                <DetailRow
                  label={t('Audio Input')}
                  value={formatTokens(other.audio_input)}
                  mono
                />
              )}
              {other.audio_output != null && other.audio_output > 0 && (
                <DetailRow
                  label={t('Audio Output')}
                  value={formatTokens(other.audio_output)}
                  mono
                />
              )}
              {other.text_input != null && other.text_input > 0 && (
                <DetailRow
                  label={t('Text Input')}
                  value={formatTokens(other.text_input)}
                  mono
                />
              )}
              {other.text_output != null && other.text_output > 0 && (
                <DetailRow
                  label={t('Text Output')}
                  value={formatTokens(other.text_output)}
                  mono
                />
              )}
            </DetailSection>
          )}

          {/* System prompt override */}
          {other?.is_system_prompt_overwritten && (
            <DetailRow
              label={t('System Prompt')}
              value={
                <StatusBadge
                  label={t('Overwritten')}
                  variant='orange'
                  size='sm'
                  copyable={false}
                />
              }
            />
          )}

          {other?.response_model && (
            <DetailSection label={t('Response Model')}>
              <ResponseModelDetails observation={other.response_model} />
            </DetailSection>
          )}
          {/* Model mapping for logs without response observations */}
          {!other?.response_model &&
            other?.is_model_mapped &&
            other?.upstream_model_name && (
              <DetailSection label={t('Model Mapping')}>
                <DetailRow
                  label={t('Request Model')}
                  value={props.log.model_name}
                  mono
                />
                <DetailRow
                  label={t('Actual Model')}
                  value={other.upstream_model_name}
                  mono
                />
              </DetailSection>
            )}

          {/* Admin billing mode indicator for non-consume */}
          {props.isAdmin &&
            !isConsume &&
            props.log.type !== 6 &&
            other?.admin_info && (
              <DetailRow
                label={t('Billing Path')}
                value={
                  <span className='flex items-center gap-1'>
                    {isUsageBillingPathLocal(other.admin_info) ? (
                      <Monitor className='size-3 text-blue-500' />
                    ) : (
                      <Cloud className='text-success size-3' />
                    )}
                    <span className='text-xs'>
                      {getUsageBillingPathLabel(t, other.admin_info)}
                    </span>
                  </span>
                }
              />
            )}

          {/* Stream status details */}
          {stream &&
            (stream.status !== 'ok' ||
              interrupted ||
              !!stream.error_count ||
              !!stream.end_error) && (
              <DetailSection label={t('Stream Status')}>
                <DetailRow
                  label={t('Status')}
                  value={
                    <StatusBadge
                      label={stream.status || t('Error')}
                      variant={stream.status === 'ok' ? 'neutral' : 'red'}
                      size='sm'
                      copyable={false}
                    />
                  }
                />
                {stream.response_status && (
                  <DetailRow
                    label={t('Response status')}
                    value={
                      <StatusBadge
                        label={stream.response_status}
                        variant={
                          stream.response_status === 'failed'
                            ? 'red'
                            : responseTone
                        }
                        size='sm'
                        copyable={false}
                      />
                    }
                  />
                )}
                {stream.end_reason && (
                  <DetailRow
                    label={t('End Reason')}
                    value={stream.end_reason}
                  />
                )}
                {(stream.error_count ?? 0) > 0 && (
                  <DetailRow
                    label={t('Soft Errors')}
                    value={String(stream.error_count)}
                  />
                )}
                {stream.end_error && (
                  <DetailRow label={t('End Error')} value={stream.end_error} />
                )}
                {Array.isArray(stream.errors) && stream.errors.length > 0 && (
                  <pre className='bg-background/60 mt-1 max-h-32 overflow-y-auto rounded border p-2 font-mono text-[11px] leading-relaxed wrap-break-word whitespace-pre-wrap'>
                    {stream.errors.join('\n')}
                  </pre>
                )}
              </DetailSection>
            )}

          {/* Subscription billing details */}
          {isSubscription && other && (
            <DetailSection label={t('Subscription Billing')}>
              {other.subscription_plan_id && (
                <DetailRow
                  label={t('Plan')}
                  value={`#${other.subscription_plan_id} ${other.subscription_plan_title || ''}`.trim()}
                />
              )}
              {other.subscription_id && (
                <DetailRow
                  label={t('Instance')}
                  value={`#${other.subscription_id}`}
                  mono
                />
              )}
              {other.subscription_pre_consumed != null && (
                <DetailRow
                  label={t('Pre-consumed')}
                  value={formatLogQuota(other.subscription_pre_consumed)}
                  mono
                />
              )}
              {other.subscription_post_delta != null &&
                other.subscription_post_delta !== 0 && (
                  <DetailRow
                    label={t('Post Delta')}
                    value={formatLogQuota(other.subscription_post_delta)}
                    mono
                  />
                )}
              {other.subscription_consumed != null && (
                <DetailRow
                  label={t('Final Consumed')}
                  value={formatLogQuota(other.subscription_consumed)}
                  mono
                />
              )}
              {other.subscription_remain != null && (
                <DetailRow
                  label={t('Remaining')}
                  value={`${formatLogQuota(other.subscription_remain)}${other.subscription_total != null ? ` / ${formatLogQuota(other.subscription_total)}` : ''}`}
                  mono
                />
              )}
            </DetailSection>
          )}

          {other?.request_plugins?.length ? (
            <DetailSection
              icon={<Workflow className='size-3.5' aria-hidden='true' />}
              iconTone='chart-3'
              label={t('Request processing')}
            >
              <RequestPluginRecord
                items={other.request_plugins}
                loadIcons={props.isRoot}
              />
            </DetailSection>
          ) : null}

          {/* Param override */}
          {other?.po && Array.isArray(other.po) && other.po.length > 0 && (
            <DetailSection
              icon={<Settings2 className='size-3.5' aria-hidden='true' />}
              iconTone='chart-3'
              label={`${t('Param Override')} (${other.po.length})`}
            >
              {other.po.filter(Boolean).map((line) => {
                const parsed = parseAuditLine(line)
                if (!parsed) return null
                return (
                  <div
                    key={`${parsed.action}-${parsed.content}`}
                    className='bg-background/60 flex min-w-0 flex-col gap-1.5 rounded border p-2 sm:flex-row sm:items-start sm:gap-2'
                  >
                    <StatusBadge
                      variant='neutral'
                      label={getParamOverrideActionLabel(parsed.action, t)}
                      className='shrink-0 font-medium'
                      copyable={false}
                    />
                    <span className='min-w-0 font-mono text-[11px] leading-relaxed break-all sm:wrap-break-word'>
                      {parsed.content}
                    </span>
                  </div>
                )
              })}
            </DetailSection>
          )}

          {/* Content */}
          {details && (
            <div className='space-y-1.5'>
              <Label className='text-xs font-semibold'>{t('Content')}</Label>
              <div className='bg-muted/30 relative min-w-0 overflow-hidden rounded-md border p-2.5'>
                <Button
                  variant='ghost'
                  size='sm'
                  className='absolute top-1.5 right-1.5 h-5 w-5 p-0'
                  onClick={() => copyToClipboard(details)}
                  title={t('Copy to clipboard')}
                  aria-label={t('Copy to clipboard')}
                >
                  {copiedText === details ? (
                    <Check className='text-success size-3' />
                  ) : (
                    <Copy className='size-3' />
                  )}
                </Button>
                <p className='min-w-0 pr-6 text-xs leading-relaxed break-all whitespace-pre-wrap sm:wrap-break-word'>
                  {details}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}

function isDisplayableType(type: number): boolean {
  return [0, 2, 5, 6].includes(type)
}

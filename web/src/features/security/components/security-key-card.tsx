import { useQueryClient } from '@tanstack/react-query'
import { KeyRound } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Turnstile } from '@/components/turnstile'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTurnstile } from '@/features/auth/hooks/use-turnstile'
import { handleServerError } from '@/lib/handle-server-error'
import { getServerErrorMessage } from '@/lib/server-error-message'

import {
  getSecurityKeyStatus,
  sendSecurityKeyCode,
  setSecurityKey,
} from '../api'

interface SecurityKeyCardProps {
  email?: string
  onBindEmail: () => void
}

export function SecurityKeyCard(props: SecurityKeyCardProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const turnstile = useTurnstile('account_security')
  const turnstileReady =
    !turnstile.isTurnstileEnabled || Boolean(turnstile.turnstileToken)
  const [configured, setConfigured] = useState(false)
  const [lockedUntil, setLockedUntil] = useState(0)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'setup' | 'change' | 'recovery'>('setup')
  const [currentKey, setCurrentKey] = useState('')
  const [key, setKey] = useState('')
  const [confirm, setConfirm] = useState('')
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    void getSecurityKeyStatus()
      .then((status) => {
        setConfigured(status.has_security_key)
        setLockedUntil(status.locked_until)
      })
      .catch(handleServerError)
  }, [])
  const close = () => {
    setOpen(false)
    setCurrentKey('')
    setKey('')
    setConfirm('')
    setCode('')
    setSent(false)
    turnstile.resetTurnstile()
  }
  const openDialog = (nextMode: 'setup' | 'change' | 'recovery') => {
    setMode(nextMode)
    setOpen(true)
  }
  const sendCode = async () => {
    if (!turnstile.validateTurnstile()) return
    setPending(true)
    try {
      await sendSecurityKeyCode(turnstile.turnstileToken)
      setSent(true)
      toast.success(t('Verification code sent! Please check your email.'))
    } catch (error) {
      handleServerError(error)
    } finally {
      setPending(false)
      turnstile.resetTurnstile()
    }
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (key.length < 6 || key.length > 10) {
      toast.error(t('Use 6 to 10 characters for the payment password.'))
      return
    }
    if (mode === 'change' && !currentKey) {
      toast.error(t('Enter your current payment password.'))
      return
    }
    if (key !== confirm) {
      toast.error(t('Payment passwords do not match.'))
      return
    }
    if (!turnstile.validateTurnstile()) return
    setPending(true)
    try {
      await setSecurityKey(
        {
          security_key: key,
          confirm_security_key: confirm,
          current_security_key: currentKey,
          verification_code: code,
          recovery: mode === 'recovery',
        },
        turnstile.turnstileToken
      )
      setConfigured(true)
      void queryClient.invalidateQueries({ queryKey: ['security-key'] })
      toast.success(t('Payment password saved.'))
      close()
    } catch (error) {
      const message = getServerErrorMessage(error)
      if (message === 'security key is too simple') {
        toast.error(
          t('Sequential or simple payment passwords are not allowed.')
        )
      } else if (message === 'current payment password is incorrect') {
        toast.error(t('Current payment password is incorrect.'))
      } else if (message === 'verification code is incorrect or expired') {
        toast.error(t('Verification code is incorrect or expired.'))
      } else if (message.includes('locked')) {
        toast.error(
          t(
            'Payment password is locked for 24 hours. Check your email for the security alert.'
          )
        )
      } else {
        handleServerError(error)
      }
    } finally {
      setPending(false)
      turnstile.resetTurnstile()
    }
  }

  const title = t(
    configured ? 'Change payment password' : 'Set payment password'
  )
  let dialogTitle = title
  if (mode === 'recovery') dialogTitle = t('Recover payment password')
  let description = configured
    ? t(
        'Payment password is set. Verify it each time you publish a red packet.'
      )
    : t('Set a payment password before publishing red packets.')
  if (lockedUntil > Date.now() / 1000) {
    description = t(
      'Payment password is locked for 24 hours. Check your email for the security alert.'
    )
  }
  return (
    <>
      <Card
        data-card-hover='false'
        className='gap-0 py-0'
        id='payment-password'
      >
        <div className='flex items-center gap-3 px-3 py-2.5 sm:px-4'>
          <IconBadge tone='neutral' size='sm'>
            <KeyRound />
          </IconBadge>
          <div className='min-w-0 flex-1 space-y-0.5'>
            <p className='text-sm font-medium'>{title}</p>
            <p className='text-muted-foreground text-xs'>{description}</p>
          </div>
          {configured && (
            <Button
              type='button'
              size='sm'
              variant='ghost'
              disabled={lockedUntil > Date.now() / 1000}
              onClick={() =>
                props.email ? openDialog('recovery') : props.onBindEmail()
              }
            >
              {t('Forgot payment password')}
            </Button>
          )}
          <Button
            type='button'
            size='sm'
            variant='outline'
            disabled={lockedUntil > Date.now() / 1000}
            onClick={() =>
              props.email
                ? openDialog(configured ? 'change' : 'setup')
                : props.onBindEmail()
            }
          >
            {title}
          </Button>
        </div>
      </Card>
      <Dialog
        open={open}
        onOpenChange={(value) => (value ? setOpen(true) : close())}
        title={dialogTitle}
        description={
          mode === 'change'
            ? t('Enter your current payment password before setting a new one.')
            : t('Verify your email to set a new payment password.')
        }
        contentClassName='sm:max-w-md'
        footer={
          <>
            <Button type='button' variant='outline' onClick={close}>
              {t('Cancel')}
            </Button>
            <Button
              type='submit'
              form='payment-password-form'
              disabled={
                pending ||
                !turnstileReady ||
                !code ||
                !key ||
                !confirm ||
                (mode === 'change' && !currentKey)
              }
            >
              {dialogTitle}
            </Button>
          </>
        }
      >
        <form
          id='payment-password-form'
          onSubmit={submit}
          className='space-y-4'
          autoComplete='off'
        >
          {mode === 'change' && (
            <div className='space-y-1.5'>
              <Label htmlFor='security-key-current'>
                {t('Current payment password')}
              </Label>
              <Input
                id='security-key-current'
                type='password'
                autoComplete='current-password'
                minLength={6}
                maxLength={10}
                value={currentKey}
                onChange={(event) => setCurrentKey(event.target.value)}
                onCopy={(event) => event.preventDefault()}
                onCut={(event) => event.preventDefault()}
                onPaste={(event) => event.preventDefault()}
                onContextMenu={(event) => event.preventDefault()}
                required
              />
            </div>
          )}
          <div className='space-y-1.5'>
            <Label htmlFor='security-key'>{t('New payment password')}</Label>
            <Input
              id='security-key'
              type='password'
              autoComplete='new-password'
              minLength={6}
              maxLength={10}
              value={key}
              onChange={(event) => setKey(event.target.value)}
              onCopy={(event) => event.preventDefault()}
              onCut={(event) => event.preventDefault()}
              onPaste={(event) => event.preventDefault()}
              onContextMenu={(event) => event.preventDefault()}
              required
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='security-key-confirm'>
              {t('Confirm payment password')}
            </Label>
            <Input
              id='security-key-confirm'
              type='password'
              autoComplete='new-password'
              minLength={6}
              maxLength={10}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              onCopy={(event) => event.preventDefault()}
              onCut={(event) => event.preventDefault()}
              onPaste={(event) => event.preventDefault()}
              onContextMenu={(event) => event.preventDefault()}
              required
            />
          </div>
          <p className='text-muted-foreground text-xs'>
            {t(
              'Use 6 to 10 characters. Sequential and simple passwords are not allowed.'
            )}
          </p>
          <div className='space-y-1.5'>
            <Label htmlFor='security-key-code'>
              {t('Email verification code')}
            </Label>
            <div className='flex gap-2'>
              <Input
                id='security-key-code'
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete='one-time-code'
                maxLength={6}
                required
              />
              <Button
                type='button'
                variant='outline'
                disabled={pending || !turnstileReady}
                onClick={() => void sendCode()}
              >
                {t(sent ? 'Resend codes' : 'Send code')}
              </Button>
            </div>
          </div>
          {turnstile.isTurnstileEnabled && (
            <Turnstile
              key={turnstile.turnstileWidgetKey}
              siteKey={turnstile.turnstileSiteKey}
              onVerify={turnstile.setTurnstileToken}
            />
          )}
        </form>
      </Dialog>
    </>
  )
}

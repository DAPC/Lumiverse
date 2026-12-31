import { useState, useCallback, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Plus, X, Pencil, Check, ChevronDown, Star, Copy } from 'lucide-react'
import { ExpandableTextarea } from '@/components/shared/ExpandedTextEditor'
import TokenCountButton from '@/components/shared/TokenCountButton'
import { BASE_FIELD_SELECTION } from '@/lib/avatarBindings'
import { uuidv7 } from '@/lib/uuid'
import styles from './AlternateFieldEditor.module.css'
import editorStyles from './CharacterEditorPage.module.css'

export interface AlternateFieldVariant {
  id: string
  label: string
  content: string
}

interface Props {
  label: string
  helper: string
  /** The character's base field value (always the "Default"). */
  value: string
  /** Alternate variants from character.extensions.alternate_fields[field]. */
  alternates?: AlternateFieldVariant[]
  /** Called when the base field value changes (editing Default variant). */
  onChange: (value: string) => void
  /** Called when the alternate variants array changes. */
  onAlternatesChange: (variants: AlternateFieldVariant[]) => void
  rows?: number
  /** Variant id that is the character-level (all chats) default for this field, if any. */
  defaultVariantId?: string | null
  /** Effective variant id in the current chat (null = base field);
   * undefined when no chat with this character is open. */
  currentChatVariantId?: string | null
  /** Set the character-level default variant (null = base field). */
  onSetDefaultForAllChats?: (variantId: string | null) => void
  /** Set the current chat's selection (a variant id, or BASE_FIELD_SELECTION). */
  onSetDefaultForCurrentChat?: (variantId: string) => void
}

export default function AlternateFieldEditor({
  label,
  helper,
  value,
  alternates,
  onChange,
  onAlternatesChange,
  rows = 4,
  defaultVariantId = null,
  currentChatVariantId,
  onSetDefaultForAllChats,
  onSetDefaultForCurrentChat,
}: Props) {
  const { t } = useTranslation('panels')
  const { t: tc } = useTranslation('common')
  const hasAlternates = alternates && alternates.length > 0
  const hasDefaultMenu = !!(onSetDefaultForAllChats || onSetDefaultForCurrentChat)
  const [activeVariantId, setActiveVariantId] = useState<string | null>(null) // null = default
  const [openDefaultMenuId, setOpenDefaultMenuId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const renameInputRef = useRef<HTMLInputElement>(null)

  // Focus rename input
  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus()
      renameInputRef.current.select()
    }
  }, [renamingId])

  const activeVariant = activeVariantId
    ? alternates?.find((v) => v.id === activeVariantId) ?? null
    : null

  // Maintain local content state for variants so the textarea doesn't read
  // stale store data between debounced saves (which caused cursor jumps).
  const [localVariantContent, setLocalVariantContent] = useState('')
  const prevVariantIdRef = useRef<string | null>(null)

  // Re-sync local content when the active variant switches
  if (activeVariantId !== prevVariantIdRef.current) {
    prevVariantIdRef.current = activeVariantId
    setLocalVariantContent(activeVariant?.content ?? '')
  }

  const activeContent = activeVariantId ? localVariantContent : value

  const handleContentChange = useCallback(
    (newContent: string) => {
      if (activeVariantId && alternates) {
        setLocalVariantContent(newContent)
        const updated = alternates.map((v) =>
          v.id === activeVariantId ? { ...v, content: newContent } : v
        )
        onAlternatesChange(updated)
      } else {
        // Editing the default — parent maintains local state via setFields()
        onChange(newContent)
      }
    },
    [activeVariantId, alternates, onChange, onAlternatesChange]
  )

  const handleAddVariant = useCallback(() => {
    const newVariant: AlternateFieldVariant = {
      id: uuidv7(),
      label: `Variant ${(alternates?.length ?? 0) + 1}`,
      content: '',
    }
    const updated = [...(alternates || []), newVariant]
    onAlternatesChange(updated)
    setActiveVariantId(newVariant.id)
  }, [alternates, onAlternatesChange])

  const handleDuplicateVariant = useCallback(
    (variant: AlternateFieldVariant) => {
      if (!alternates) return
      const index = alternates.findIndex((v) => v.id === variant.id)
      if (index < 0) return
      const copy: AlternateFieldVariant = {
        id: uuidv7(),
        label: `${variant.label} (${tc('actions.copy')})`,
        // The active variant's latest text lives in local state between saves.
        content: variant.id === activeVariantId ? localVariantContent : variant.content,
      }
      const updated = [...alternates.slice(0, index + 1), copy, ...alternates.slice(index + 1)]
      onAlternatesChange(updated)
      setActiveVariantId(copy.id)
    },
    [activeVariantId, alternates, localVariantContent, onAlternatesChange, tc]
  )

  const handleDuplicateDefault = useCallback(() => {
    const copy: AlternateFieldVariant = {
      id: uuidv7(),
      label: `${t('characterEditor.alternateField.default')} (${tc('actions.copy')})`,
      content: value,
    }
    onAlternatesChange([copy, ...(alternates || [])])
    setActiveVariantId(copy.id)
    setOpenDefaultMenuId(null)
  }, [alternates, onAlternatesChange, tc, t, value])

  const handleDeleteVariant = useCallback(
    (variantId: string) => {
      if (!alternates) return
      const updated = alternates.filter((v) => v.id !== variantId)
      onAlternatesChange(updated)
      if (activeVariantId === variantId) {
        setActiveVariantId(null)
      }
    },
    [alternates, activeVariantId, onAlternatesChange]
  )

  const handleStartRename = useCallback((variant: AlternateFieldVariant) => {
    setRenamingId(variant.id)
    setRenameValue(variant.label)
  }, [])

  const handleFinishRename = useCallback(() => {
    if (!renamingId || !alternates) return
    const trimmed = renameValue.trim()
    if (trimmed) {
      const updated = alternates.map((v) =>
        v.id === renamingId ? { ...v, label: trimmed } : v
      )
      onAlternatesChange(updated)
    }
    setRenamingId(null)
  }, [renamingId, renameValue, alternates, onAlternatesChange])

  // In-flow panel rendered below the variant bar (not a floating popover),
  // so it expands the layout instead of overlaying/clipping.
  const renderDefaultPanel = () => {
    if (!openDefaultMenuId) return null
    const targetVariantId = openDefaultMenuId === 'default' ? null : openDefaultMenuId
    const isVariant = targetVariantId !== null
    const currentChatActive = currentChatVariantId !== undefined
      && (isVariant ? currentChatVariantId === targetVariantId : currentChatVariantId === null)
    const allChatsActive = isVariant
      ? defaultVariantId === targetVariantId
      : !defaultVariantId
    const close = () => setOpenDefaultMenuId(null)

    return (
      <div className={styles.variantMenuPanel} role="menu">
        <button
          type="button"
          role="menuitem"
          className={styles.variantMenuItem}
          disabled={!currentChatActive && !onSetDefaultForCurrentChat}
          onClick={() => {
            onSetDefaultForCurrentChat?.(isVariant ? targetVariantId : BASE_FIELD_SELECTION)
            close()
          }}
        >
          <span className={styles.variantMenuCheck}>{currentChatActive && <Check size={12} />}</span>
          <span className={styles.variantMenuItemText}>
            {t(isVariant ? 'characterEditor.alternateField.defaultForCurrentChat' : 'characterEditor.alternateField.baseForCurrentChat')}
            {currentChatVariantId === undefined && (
              <span className={styles.variantMenuHint}>
                {t('characterEditor.alternateField.currentChatUnavailable')}
              </span>
            )}
          </span>
        </button>
        <button
          type="button"
          role="menuitem"
          className={styles.variantMenuItem}
          disabled={!onSetDefaultForAllChats || (!isVariant && allChatsActive)}
          onClick={() => {
            onSetDefaultForAllChats?.(isVariant ? targetVariantId : null)
            close()
          }}
        >
          <span className={styles.variantMenuCheck}>{allChatsActive && <Check size={12} />}</span>
          <span className={styles.variantMenuItemText}>
            {t(isVariant ? 'characterEditor.alternateField.defaultForAllChats' : 'characterEditor.alternateField.baseForAllChats')}
          </span>
        </button>
      </div>
    )
  }

  const renderDefaultMenuButton = (targetVariantId: string | null) => {
    if (!hasDefaultMenu) return null
    const menuId = targetVariantId ?? 'default'
    return (
      <button
        type="button"
        className={styles.variantMenuBtn}
        title={t('characterEditor.alternateField.setDefaultMenu')}
        aria-haspopup="menu"
        aria-expanded={openDefaultMenuId === menuId}
        onClick={(e) => {
          e.stopPropagation()
          setOpenDefaultMenuId((prev) => (prev === menuId ? null : menuId))
        }}
      >
        <ChevronDown size={12} />
      </button>
    )
  }

  // No alternates: render like original Field, with an "Add variant" link
  if (!hasAlternates) {
    return (
      <div className={editorStyles.fieldGroup}>
        <div className={styles.headerRow}>
          <span className={editorStyles.fieldLabel}>{label}</span>
          <div className={styles.headerActions}>
            <TokenCountButton text={value} />
            <button
              type="button"
              className={styles.variantMenuBtn}
              title={t('characterEditor.alternateField.duplicateVariant')}
              onClick={handleDuplicateDefault}
            >
              <Copy size={11} />
            </button>
            <button type="button" className={styles.addVariantLink} onClick={handleAddVariant}>
              <Plus size={11} />
              {t('characterEditor.alternateField.addVariant')}
            </button>
          </div>
        </div>
        <span className={editorStyles.fieldHelper}>{helper}</span>
        <ExpandableTextarea
          className={editorStyles.fieldTextarea}
          value={value}
          onChange={onChange}
          rows={rows}
          title={label}
          placeholder={t('characterEditor.alternateField.fieldPlaceholder', { label })}
        />
      </div>
    )
  }

  return (
    <div className={editorStyles.fieldGroup}>
      <div className={styles.headerRow}>
        <span className={editorStyles.fieldLabel}>{label}</span>
        <TokenCountButton text={activeContent} />
      </div>
      <span className={editorStyles.fieldHelper}>{helper}</span>

      {/* Variant tabs */}
      <div className={styles.variantBar}>
        <div className={styles.variantTabWrapper}>
          <button
            type="button"
            className={`${styles.variantTab} ${!activeVariantId ? styles.variantTabActive : ''}`}
            onClick={() => { setActiveVariantId(null); setOpenDefaultMenuId(null) }}
          >
            {t('characterEditor.alternateField.default')}
          </button>
          <button
            type="button"
            className={styles.variantMenuBtn}
            title={t('characterEditor.alternateField.duplicateVariant')}
            onClick={handleDuplicateDefault}
          >
            <Copy size={12} />
          </button>
          {renderDefaultMenuButton(null)}
        </div>
        {alternates!.map((variant) => (
          <div key={variant.id} className={styles.variantTabWrapper}>
            {renamingId === variant.id ? (
              <div className={styles.renameWrapper}>
                <input
                  ref={renameInputRef}
                  className={styles.renameInput}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={handleFinishRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleFinishRename()
                    if (e.key === 'Escape') setRenamingId(null)
                  }}
                />
                <button type="button" className={styles.renameConfirm} onClick={handleFinishRename}>
                  <Check size={10} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={`${styles.variantTab} ${activeVariantId === variant.id ? styles.variantTabActive : ''}`}
                onClick={() => { setActiveVariantId(variant.id); setOpenDefaultMenuId(null) }}
              >
                {variant.label}
                {variant.id === defaultVariantId && (
                  <Star size={10} className={styles.variantDefaultStar} aria-label={t('characterEditor.alternateField.defaultForAllChatsBadge')} />
                )}
              </button>
            )}
            {renamingId !== variant.id && renderDefaultMenuButton(variant.id)}
            {activeVariantId === variant.id && renamingId !== variant.id && (
              <div className={styles.variantActions}>
                <button type="button" onClick={() => handleDuplicateVariant(variant)} title={t('characterEditor.alternateField.duplicateVariant')}>
                  <Copy size={10} />
                </button>
                <button type="button" onClick={() => handleStartRename(variant)} title={tc('actions.edit')}>
                  <Pencil size={10} />
                </button>
                <button type="button" onClick={() => handleDeleteVariant(variant.id)} title={t('characterEditor.alternateField.deleteVariant')}>
                  <X size={10} />
                </button>
              </div>
            )}
          </div>
        ))}
        <button type="button" className={styles.addVariantBtn} onClick={handleAddVariant} title={t('characterEditor.alternateField.addVariantTitle')}>
          <Plus size={12} />
        </button>
      </div>

      {hasDefaultMenu && renderDefaultPanel()}

      {/* Active variant textarea */}
      <ExpandableTextarea
        className={editorStyles.fieldTextarea}
        value={activeContent}
        onChange={handleContentChange}
        rows={rows}
        title={activeVariant ? `${label} — ${activeVariant.label}` : label}
        placeholder={t('characterEditor.alternateField.fieldPlaceholder', { label })}
      />
    </div>
  )
}

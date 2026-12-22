import React, { useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native'
import {
  TouchOutsideProvider,
  TouchOutsideNative,
  useTouchOutsideNative
} from 'react-touch-outside'

// React Native has no document-level touch events, so outside detection needs ONE
// <TouchOutsideProvider as={View}> around your app (or screen). It observes every touch with
// onTouchStartCapture / onTouchEndCapture without becoming the responder.
export default function App() {
  return (
    <TouchOutsideProvider as={View} style={{ flex: 1 }}>
      <MobileModal />
      <MobileDropdown />
    </TouchOutsideProvider>
  )
}

// Hook API: attach `ref` AND spread `touchProps` onto the monitored View.
function MobileModal() {
  const [isOpen, setIsOpen] = useState(false)

  const { ref, touchProps, isOutside } = useTouchOutsideNative(() => {
    setIsOpen(false)
  }, {
    enabled: isOpen,
    // 'touchend' = tap semantics: a touch that turns into a scroll (moves > 10pt) is ignored
    eventType: 'touchend'
  })

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.button}
        onPress={() => setIsOpen(true)}
      >
        <Text style={styles.buttonText}>Open Modal</Text>
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.overlay}>
          <View ref={ref} {...touchProps} style={styles.modal}>
            <Text style={styles.title}>Mobile Modal</Text>
            <Text style={styles.subtitle}>Touch outside to close</Text>
            <Text style={styles.status}>
              Outside touched: {isOutside ? 'Yes' : 'No'}
            </Text>
          </View>
        </View>
      )}
    </View>
  )
}

// Nested layers: give both the same `stack` (true = shared default stack). A child layer that
// opens together with its parent is stacked above it (render order, since 1.8.0), so an outside
// tap closes the child first. Hooks and <TouchOutsideNative> can be mixed.
function NestedSheet({ onClose }: { onClose: () => void }) {
  const sheet = useTouchOutsideNative(() => onClose(), { stack: true, eventType: 'touchend' })
  const [menuOpen, setMenuOpen] = useState(true)
  return (
    <View ref={sheet.ref} {...sheet.touchProps} style={styles.modal}>
      <Text style={styles.title}>Sheet</Text>
      {menuOpen && (
        <TouchOutsideNative as={View} stack eventType="touchend" onOutside={() => setMenuOpen(false)}>
          <Text style={styles.subtitle}>Menu (closes first)</Text>
        </TouchOutsideNative>
      )}
    </View>
  )
}

// Component API: pass the host component via `as={View}`.
function MobileDropdown() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <View style={styles.container}>
      <TouchOutsideNative
        as={View}
        enabled={isOpen}
        eventType="touchend"
        onOutside={() => setIsOpen(false)}
        style={styles.dropdownContainer}
      >
        <TouchableOpacity
          style={styles.dropdownButton}
          onPress={() => setIsOpen(!isOpen)}
        >
          <Text style={styles.dropdownButtonText}>
            Menu {isOpen ? '▲' : '▼'}
          </Text>
        </TouchableOpacity>

        {isOpen && (
          <View style={styles.dropdownMenu}>
            {['Option 1', 'Option 2', 'Option 3'].map((label) => (
              <TouchableOpacity
                key={label}
                style={styles.dropdownItem}
                onPress={() => setIsOpen(false)}
              >
                <Text style={styles.dropdownItemText}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </TouchOutsideNative>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  button: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    marginBottom: 20,
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modal: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 12,
    margin: 20,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 10,
  },
  status: {
    fontSize: 12,
    color: '#999',
  },
  dropdownContainer: {
    position: 'relative',
  },
  dropdownButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  dropdownButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  dropdownMenu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    backgroundColor: 'white',
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
    marginTop: 5,
  },
  dropdownItem: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  dropdownItemText: {
    fontSize: 16,
    color: '#333',
  },
})

export { MobileModal, MobileDropdown, NestedSheet }

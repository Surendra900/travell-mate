import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parsePassengerCommand,
  parseQuickActions,
  generateSmartAiReply,
  normalizeTravelText
} from '../src/utils/aiAssistantEngine.js'

test('AI Assistant Engine - 20 Diverse Test Scenarios', async (t) => {
  // Scenario 1: Add single passenger with full details (Name, Age, Gender, Berth)
  await t.test('Scenario 1: Add passenger with name, age, gender, berth', () => {
    const res = parsePassengerCommand('Add passenger Surendra age 28 male lower berth')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'add')
    assert.equal(res.count, 1)
    assert.equal(res.passengers[0].name, 'Surendra')
    assert.equal(res.passengers[0].age, '28')
    assert.equal(res.passengers[0].gender, 'M')
    assert.equal(res.passengers[0].berth, 'Lower')
  })

  // Scenario 2: Add passenger with simple format (female, age)
  await t.test('Scenario 2: Add passenger Priya 24 female', () => {
    const res = parsePassengerCommand('add passenger Priya 24 female')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'add')
    assert.equal(res.passengers[0].name, 'Priya')
    assert.equal(res.passengers[0].age, '24')
    assert.equal(res.passengers[0].gender, 'F')
    assert.equal(res.passengers[0].berth, 'No Preference')
  })

  // Scenario 3: Add 2 passengers in one sentence
  await t.test('Scenario 3: Add 2 passengers Rahul and Sneha with different berths', () => {
    const res = parsePassengerCommand('add 2 passengers: Rahul age 30 M and Sneha age 27 F side lower')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'add')
    assert.equal(res.passengers.length, 2)
    assert.equal(res.passengers[0].name, 'Rahul')
    assert.equal(res.passengers[0].gender, 'M')
    assert.equal(res.passengers[1].name, 'Sneha')
    assert.equal(res.passengers[1].gender, 'F')
    assert.equal(res.passengers[1].berth, 'Side Lower')
  })

  // Scenario 4: Passenger command with upper berth
  await t.test('Scenario 4: Passenger Ramesh 45 male upper berth', () => {
    const res = parsePassengerCommand('passenger Ramesh 45 male upper berth')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'add')
    assert.equal(res.passengers[0].name, 'Ramesh')
    assert.equal(res.passengers[0].age, '45')
    assert.equal(res.passengers[0].gender, 'M')
    assert.equal(res.passengers[0].berth, 'Upper')
  })

  // Scenario 5: Comma-separated passenger format
  await t.test('Scenario 5: Comma-separated John Doe, 35, M, Middle', () => {
    const res = parsePassengerCommand('add passenger John Doe, 35, M, Middle')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'add')
    assert.equal(res.passengers[0].name, 'John Doe')
    assert.equal(res.passengers[0].age, '35')
    assert.equal(res.passengers[0].gender, 'M')
    assert.equal(res.passengers[0].berth, 'Middle')
  })

  // Scenario 6: Senior citizen passenger format
  await t.test('Scenario 6: Senior citizen Kavita 65 female lower berth', () => {
    const res = parsePassengerCommand('add passenger Kavita 65 female lower berth')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'add')
    assert.equal(res.passengers[0].name, 'Kavita')
    assert.equal(res.passengers[0].age, '65')
    assert.equal(res.passengers[0].gender, 'F')
    assert.equal(res.passengers[0].berth, 'Lower')
  })

  // Scenario 7: Update passenger count only ("set passengers to 3")
  await t.test('Scenario 7: set passengers to 3', () => {
    const res = parsePassengerCommand('set passengers to 3')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'set_count')
    assert.equal(res.count, 3)
  })

  // Scenario 8: Update passenger count informal ("4 travellers")
  await t.test('Scenario 8: 4 travellers', () => {
    const res = parsePassengerCommand('for 4 travellers')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'set_count')
    assert.equal(res.count, 4)
  })

  // Scenario 9: Remove passenger by name
  await t.test('Scenario 9: remove passenger Sneha', () => {
    const existing = [
      { id: 1, name: 'Rahul', age: '30', gender: 'M', berth: 'No Preference' },
      { id: 2, name: 'Sneha', age: '27', gender: 'F', berth: 'Side Lower' }
    ]
    const res = parsePassengerCommand('remove passenger Sneha', existing)
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'remove')
    assert.equal(res.passengers.length, 1)
    assert.equal(res.passengers[0].name, 'Rahul')
  })

  // Scenario 10: Clear all passengers
  await t.test('Scenario 10: clear all passengers', () => {
    const res = parsePassengerCommand('clear all passengers')
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'clear')
    assert.equal(res.passengers[0].name, '')
  })

  // Scenario 11: List / show passengers
  await t.test('Scenario 11: show my passengers', () => {
    const existing = [{ id: 1, name: 'Surendra', age: '28', gender: 'M', berth: 'Lower' }]
    const res = parsePassengerCommand('show my passengers', existing)
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.action, 'list')
    assert.match(res.reply, /Surendra/)
  })

  // Scenario 12: Cap passengers to max 6
  await t.test('Scenario 12: Max 6 passengers allowed under General quota', () => {
    const existing = [
      { id: 1, name: 'P1', age: '20', gender: 'M', berth: 'Lower' },
      { id: 2, name: 'P2', age: '21', gender: 'F', berth: 'Upper' },
      { id: 3, name: 'P3', age: '22', gender: 'M', berth: 'Middle' },
      { id: 4, name: 'P4', age: '23', gender: 'F', berth: 'Side Lower' },
      { id: 5, name: 'P5', age: '24', gender: 'M', berth: 'Side Upper' }
    ]
    const res = parsePassengerCommand('add passenger P6 25 M and P7 26 F', existing)
    assert.equal(res.isPassengerAction, true)
    assert.equal(res.passengers.length, 6) // Capped at 6
  })

  // Scenario 13: Quick Action - Search Now
  await t.test('Scenario 13: Quick action - search now', () => {
    const actions = parseQuickActions('search tickets for me')
    assert.equal(actions.searchNow, true)
  })

  // Scenario 14: Quick Action - Open Tatkal Desk
  await t.test('Scenario 14: Quick action - open tatkal desk', () => {
    const actions = parseQuickActions('open tatkal live countdown desk')
    assert.equal(actions.action, 'open_tatkal')
  })

  // Scenario 15: Quick Action - Check PNR
  await t.test('Scenario 15: Quick action - check pnr', () => {
    const actions = parseQuickActions('check my pnr status')
    assert.equal(actions.action, 'open_pnr')
  })

  // Scenario 16: Conversational Greeting ("hii")
  await t.test('Scenario 16: Conversational Greeting "hii"', () => {
    const reply = generateSmartAiReply({ message: 'hii' })
    assert.match(reply, /Hello! 👋/i)
    assert.match(reply, /TravelMate AI/i)
    assert.doesNotMatch(reply, /temporarily unavailable/i)
  })

  // Scenario 17: Well-being inquiry ("how are you")
  await t.test('Scenario 17: Well-being inquiry "howare you"', () => {
    const reply = generateSmartAiReply({ message: 'howare you doing today?' })
    assert.match(reply, /doing wonderful/i)
    assert.doesNotMatch(reply, /temporarily unavailable/i)
  })

  // Scenario 18: Tatkal Timings & Policy inquiry
  await t.test('Scenario 18: Tatkal Timings & Rules inquiry', () => {
    const reply = generateSmartAiReply({ message: 'What are Tatkal booking timings and rules?' })
    assert.match(reply, /10:00 AM IST/i)
    assert.match(reply, /11:00 AM IST/i)
    assert.match(reply, /Maximum \*\*4 passengers\*\*/i)
  })

  // Scenario 19: RAC vs WL boarding rules inquiry
  await t.test('Scenario 19: RAC vs WL boarding rules inquiry', () => {
    const reply = generateSmartAiReply({ message: 'Can I travel with RAC or WL?' })
    assert.match(reply, /RAC \(Reservation Against Cancellation\)/i)
    assert.match(reply, /WL \(Waitlist\)/i)
  })

  // Scenario 20: Route Detected Summary
  await t.test('Scenario 20: Route Detected Summary', () => {
    const reply = generateSmartAiReply({
      message: 'train from Kochi to Chennai',
      detectedRoute: {
        routeDetected: true,
        patch: { from: 'Kochi', to: 'Chennai', transportMode: 'Train', passengers: 2 }
      }
    })
    assert.match(reply, /Kochi/i)
    assert.match(reply, /Chennai/i)
    assert.match(reply, /2 passenger/i)
    assert.doesNotMatch(reply, /temporarily unavailable/i)
  })
})

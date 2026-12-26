package app.kinship.contacts

import android.Manifest
import android.content.ContentProviderOperation
import android.content.ContentUris
import android.content.ContentValues
import android.graphics.Bitmap
import android.net.Uri
import android.provider.ContactsContract
import android.provider.ContactsContract.AggregationExceptions
import android.provider.ContactsContract.CommonDataKinds
import android.provider.ContactsContract.Contacts
import android.provider.ContactsContract.Data
import android.provider.ContactsContract.PhoneLookup
import android.provider.ContactsContract.RawContacts
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.File

private const val NAME = CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE
private const val PHONE = CommonDataKinds.Phone.CONTENT_ITEM_TYPE
private const val EMAIL = CommonDataKinds.Email.CONTENT_ITEM_TYPE
private const val POSTAL = CommonDataKinds.StructuredPostal.CONTENT_ITEM_TYPE
private const val EVENT = CommonDataKinds.Event.CONTENT_ITEM_TYPE
private const val NICKNAME = CommonDataKinds.Nickname.CONTENT_ITEM_TYPE
private const val RELATION = CommonDataKinds.Relation.CONTENT_ITEM_TYPE
private const val WEBSITE = CommonDataKinds.Website.CONTENT_ITEM_TYPE
private const val PHOTO = CommonDataKinds.Photo.CONTENT_ITEM_TYPE

/** Runs against Android's real contacts database. Use an emulator, never a phone with contacts on it. */
@RunWith(AndroidJUnit4::class)
class ContactStoreTest {
  @get:Rule val permission: GrantPermissionRule = GrantPermissionRule.grant(Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS)

  private val context = InstrumentationRegistry.getInstrumentation().targetContext
  private val resolver = context.contentResolver
  private val store = ContactStore(context)
  private val made = mutableListOf<String>()

  @After fun removeWhatWasMade() = made.forEach { resolver.delete(ContentUris.withAppendedId(RawContacts.CONTENT_URI, it.toLong()), null, null) }

  private fun raw(type: String?, vararg rows: Map<String, String>): String {
    val ops = arrayListOf(ContentProviderOperation.newInsert(RawContacts.CONTENT_URI).withValue(RawContacts.ACCOUNT_TYPE, type).withValue(RawContacts.ACCOUNT_NAME, type?.let { "tester" }).build())
    rows.forEach { row -> ops += ContentProviderOperation.newInsert(Data.CONTENT_URI).withValueBackReference(Data.RAW_CONTACT_ID, 0).withValues(ContentValues().apply { row.forEach { (k, v) -> put(k, v) } }).build() }
    return resolver.applyBatch(ContactsContract.AUTHORITY, ops).first().uri!!.lastPathSegment!!.also { made += it }
  }

  private fun one(uri: Uri, column: String, where: String?, vararg args: String): String? =
    resolver.query(uri, arrayOf(column), where, args, null)!!.use { if (it.moveToFirst()) it.getString(0) else null }

  private fun contactOf(raw: String) = one(RawContacts.CONTENT_URI, RawContacts.CONTACT_ID, "_id = ?", raw)!!
  private fun displayName(contact: String) = one(Contacts.CONTENT_URI, Contacts.DISPLAY_NAME, "_id = ?", contact)
  private fun join(a: String, b: String) {
    resolver.update(AggregationExceptions.CONTENT_URI, ContentValues().apply {
      put(AggregationExceptions.TYPE, AggregationExceptions.TYPE_KEEP_TOGETHER); put(AggregationExceptions.RAW_CONTACT_ID1, a); put(AggregationExceptions.RAW_CONTACT_ID2, b)
    }, null, null)
    assertEquals(contactOf(a), contactOf(b))
  }
  private fun StoredContact.versions() = raws.associate { it.id to it.version }
  private fun StoredContact.row(mime: String, raw: String? = null) = raws.first { raw == null || it.id == raw }.rows.first { it.mime == mime }
  private fun name(given: String, family: String, middle: String? = null) = listOfNotNull(Data.MIMETYPE to NAME, "data2" to given, "data3" to family, middle?.let { "data5" to it }).toMap()
  private fun phone(number: String, type: String = "2") = mapOf(Data.MIMETYPE to PHONE, "data1" to number, "data2" to type)

  @Test fun changesOnlyTheEntryThatWasEdited() {
    val raw = raw(null, name("Nora", "Whitfield"), phone("4145550142"), phone("4145550199", "3"), mapOf(Data.MIMETYPE to EVENT, "data1" to "sometime in June", "data2" to "3"))
    val id = contactOf(raw)
    val before = store.read(id)!!
    val row = before.raws.single().rows.first { it.mime == PHONE }
    val after = store.save(id, before.versions(), listOf(Edit.Update(row.id, mapOf("data1" to "4145550150")))).let { store.read(it)!! }
    assertEquals(before.raws.single().rows.filter { it.id != row.id }, after.raws.single().rows.filter { it.id != row.id })
    assertEquals("4145550150", after.raws.single().rows.first { it.id == row.id }.values["data1"])
    assertEquals("2", after.raws.single().rows.first { it.id == row.id }.values["data2"])
    // The dialer finds the new number, and no longer the old one.
    assertEquals(id, one(Uri.withAppendedPath(PhoneLookup.CONTENT_FILTER_URI, "4145550150"), PhoneLookup._ID, null))
    assertNull(one(Uri.withAppendedPath(PhoneLookup.CONTENT_FILTER_URI, "4145550142"), PhoneLookup._ID, null))
  }

  @Test fun keepsTheMiddleNameWhenTheSurnameChanges() {
    val id = contactOf(raw(null, name("Nora", "Whitfield", "Jane")))
    val before = store.read(id)!!
    store.save(id, before.versions(), listOf(Edit.Update(before.row(NAME).id, mapOf("data3" to "Bell"))))
    assertEquals("Nora Jane Bell", displayName(id))
  }

  @Test fun rewritesTheWholeAddressWhenOnePartChanges() {
    val id = contactOf(raw(null, name("Nora", "Whitfield"), mapOf(Data.MIMETYPE to POSTAL, "data2" to "1", "data4" to "218 Alder St", "data7" to "Milwaukee")))
    val before = store.read(id)!!
    store.save(id, before.versions(), listOf(Edit.Update(before.row(POSTAL).id, mapOf("data7" to "Madison"))))
    val whole = store.read(id)!!.row(POSTAL).values["data1"]!!
    assertTrue(whole, whole.contains("Madison") && whole.contains("218 Alder St") && !whole.contains("Milwaukee"))
  }

  @Test fun showsTheNewNameWhenAnAppKeepsACopyWithTheOldOne() {
    val own = raw("com.google", name("Nora", "Whitfield"), phone("4145550142"))
    val app = raw("com.whatsapp", name("Nora", "Whitfield"), phone("4145550142"))
    join(own, app)
    val id = contactOf(own)
    val before = store.read(id)!!
    assertEquals(mapOf(own to true, app to false), before.raws.associate { it.id to it.canWrite })
    val after = store.save(id, before.versions().filterKeys { it == own }, listOf(Edit.Update(before.row(NAME, own).id, mapOf("data3" to "Bell", Data.IS_SUPER_PRIMARY to "1"))))
    assertEquals(id, after)
    assertEquals("Nora Bell", displayName(after))
    assertEquals("Whitfield", store.read(after)!!.row(NAME, app).values["data3"])
    assertThrows(NotEditableException::class.java) {
      val now = store.read(after)!!
      store.save(after, now.versions(), listOf(Edit.Update(now.row(PHONE, app).id, mapOf("data1" to "1"))))
    }
  }

  @Test fun savesNothingWhenTheContactChangedMeanwhile() {
    val raw = raw(null, name("Nora", "Whitfield"), phone("4145550142"))
    val id = contactOf(raw)
    val before = store.read(id)!!
    resolver.insert(Data.CONTENT_URI, ContentValues().apply { put(Data.RAW_CONTACT_ID, raw); put(Data.MIMETYPE, EMAIL); put("data1", "nora@whitfield.example") })
    assertNotEquals(before.raws.single().version, store.read(id)!!.raws.single().version)
    assertThrows(ChangedMeanwhileException::class.java) { store.save(id, before.versions(), listOf(Edit.Update(before.row(PHONE).id, mapOf("data1" to "1")))) }
    assertEquals("4145550142", store.read(id)!!.row(PHONE).values["data1"])
  }

  @Test fun savesNothingWhenOneEntryIsGone() {
    val id = contactOf(raw(null, name("Nora", "Whitfield"), phone("4145550142")))
    val before = store.read(id)!!
    assertThrows(ChangedMeanwhileException::class.java) {
      store.save(id, before.versions(), listOf(Edit.Update(before.row(PHONE).id, mapOf("data1" to "1")), Edit.Delete("999999999")))
    }
    assertEquals(before, store.read(id))
  }

  @Test fun addsAndDeletesEntries() {
    val raw = raw(null, name("Nora", "Whitfield"), phone("4145550142"))
    val id = contactOf(raw)
    val before = store.read(id)!!
    store.save(id, before.versions(), listOf(Edit.Delete(before.row(PHONE).id), Edit.Insert(raw, EMAIL, mapOf("data1" to "nora@whitfield.example", "data2" to "1"))))
    val after = store.read(id)!!.raws.single().rows
    assertFalse(after.any { it.mime == PHONE })
    assertEquals("nora@whitfield.example", after.single { it.mime == EMAIL }.values["data1"])
  }

  @Test fun createsAContactWhereAndroidKeepsNewOnes() {
    val id = store.create(null, listOf(Edit.Insert("", NAME, mapOf("data2" to "Jun", "data3" to "Park")), Edit.Insert("", PHONE, mapOf("data1" to "4145550143", "data2" to "2"))))
    val stored = store.read(id)!!
    made += stored.raws.map { it.id }
    assertEquals("Jun Park", displayName(id))
    assertEquals("4145550143", stored.row(PHONE).values["data1"])
    assertTrue(stored.raws.single().canWrite)
    assertTrue(store.accounts().any { it.type == stored.raws.single().accountType })
    store.defaultAccount()
  }

  /** The text here is what `form.ts` and `writer.ts` send. */
  @Test fun understandsWhatTheAppSends() {
    val json = ContactJson(store)
    val home = JSONObject(json.accounts())
    assertTrue(home.has("default") && home.getJSONArray("all").length() >= 0)
    val id = json.create("""{"account":null,"rows":[{"op":"insert","raw":"","mime":"$NAME","values":{"data4":null,"data2":"Ruth","data5":null,"data3":"Ito","data6":null}},{"op":"insert","raw":"","mime":"$EVENT","values":{"data1":"--04-30","data2":"3","data3":null}}]}""")
    val raw = JSONObject(json.read(id)!!).getJSONArray("raws").getJSONObject(0)
    made += raw.getString("id")
    val rows = raw.getJSONArray("rows").let { r -> List(r.length(), r::getJSONObject) }
    val date = rows.first { it.getString("mime") == EVENT }
    assertEquals("--04-30", date.getJSONObject("values").getString("data1"))
    assertTrue(date.getJSONObject("values").isNull("data3"))
    val name = rows.first { it.getString("mime") == NAME }.getString("id")
    val plan = { version: String -> """{"versions":{"${raw.getString("id")}":"$version"},"edits":[{"op":"update","row":"$name","values":{"data3":null}},{"op":"delete","row":"${date.getString("id")}"},{"op":"insert","raw":"${raw.getString("id")}","mime":"$PHONE","values":{"data1":"4145550144","data2":"0","data3":"Studio"}}],"leftWith":[]}""" }
    assertThrows(ChangedMeanwhileException::class.java) { json.save(id, plan("0")) }
    val after = store.read(json.save(id, plan(raw.getString("version"))))!!.raws.single().rows
    assertEquals(setOf(NAME, PHONE), after.map { it.mime }.toSet())
    assertEquals("Studio", after.first { it.mime == PHONE }.values["data3"])
    assertEquals("Ruth", displayName(id))
  }

  private fun part(raw: String) = Part(listOf(raw), store.read(contactOf(raw))!!.row(NAME, raw).id)

  @Test fun joinsContactsWithoutChangingThemAndTakesItBack() {
    val parts = listOf(raw("com.google", name("Sarah", "Bell"), phone("4145550142")), raw("com.google", name("Sis", "Mobile"), phone("4145550142")), raw(null, name("Sarah", "B"), phone("4145550199")))
    val before = parts.map { store.read(contactOf(it))!! }
    val names = parts.map { displayName(contactOf(it)) }
    assertEquals(3, parts.map(::contactOf).toSet().size)
    val plan = parts.map(::part)
    val id = store.join(plan, plan[0].nameRow)
    assertEquals(setOf(id), parts.map(::contactOf).toSet())
    assertEquals("Sarah Bell", displayName(id))
    assertEquals(before.flatMap { it.raws }.flatMap { it.rows }.toSet(), store.read(id)!!.raws.flatMap { it.rows }.toSet())
    val apart = store.separate(plan)
    assertEquals(3, apart.toSet().size)
    assertEquals(names, apart.map { displayName(it!!) })
    assertEquals(before.map { b -> b.raws.map { it.rows } }, apart.map { a -> store.read(a!!)!!.raws.map { it.rows } })
    // It can be done again after an undo.
    assertEquals("Sis Mobile", displayName(store.join(plan, plan[1].nameRow)))
  }

  @Test fun keepsAnAppsCopyWithItsOwnContactWhenTakenBack() {
    val own = raw("com.google", name("Nora", "Whitfield"), phone("4145550142"))
    val app = raw("com.whatsapp", name("Nora", "W"), phone("4145550142"))
    join(own, app)
    val other = raw("com.google", name("Nora", "Work"), phone("4145550177"))
    val shown = displayName(contactOf(own))
    val first = store.read(contactOf(own))!!
    val plan = listOf(Part(listOf(own, app), first.row(NAME, first.nameRawId!!).id), part(other))
    val id = store.join(plan, plan[1].nameRow)
    assertEquals("Nora Work", displayName(id))
    val apart = store.separate(plan)
    assertEquals(contactOf(own), contactOf(app))
    assertNotEquals(contactOf(own), contactOf(other))
    assertEquals(listOf(contactOf(own), contactOf(other)), apart)
    if (first.nameRawId == own) assertEquals(shown, displayName(contactOf(own)))
  }

  @Test fun takesBackAJoinWhenOneContactIsGone() {
    val parts = listOf(raw(null, name("Jun", "Park")), raw(null, name("June", "Parker")))
    val plan = parts.map(::part)
    val json = ContactJson(store)
    val text = """{"parts":[{"raws":["${parts[0]}"],"nameRow":"${plan[0].nameRow}"},{"raws":["${parts[1]}"],"nameRow":null}],"nameRow":null}"""
    json.join(text)
    resolver.delete(ContentUris.withAppendedId(RawContacts.CONTENT_URI, parts[1].toLong()), null, null)
    assertEquals("[\"${contactOf(parts[0])}\",null]", json.separate(text))
    assertThrows(ChangedMeanwhileException::class.java) { json.join(text) }
  }

  @Test fun saysWhoIsInEachAccountButLeavesOutAppsCopies() {
    val phone = raw(null, name("Nora", "Whitfield"))
    val own = raw("com.google", name("Jun", "Park"), phone("4145550143"))
    val app = raw("com.whatsapp", name("Jun", "P"), phone("4145550143"))
    join(own, app)
    val all = org.json.JSONArray(ContactJson(store).members()).let { a -> List(a.length(), a::getJSONObject) }
    val ids = { type: String? -> all.filter { if (type == null) it.isNull("type") else it.optString("type") == type }.flatMap { m -> m.getJSONArray("contacts").let { c -> List(c.length(), c::getString) } } }
    assertTrue(contactOf(phone) in ids(null) && contactOf(phone) !in ids("com.google"))
    assertEquals(1, ids("com.google").count { it == contactOf(own) })
    assertEquals(emptyList<String>(), ids("com.whatsapp"))
  }

  @Test fun deletesAContactWithAllItsCopiesAndNobodyElse() {
    val own = raw("com.google", name("Nora", "Whitfield"), phone("4145550142"))
    val app = raw("com.whatsapp", name("Nora", "W"), phone("4145550142"))
    join(own, app)
    val other = raw("com.google", name("Jun", "Park"), phone("4145550143"))
    val id = contactOf(own)
    val shown = store.read(id)!!.versions()
    assertThrows(ChangedMeanwhileException::class.java) { store.delete(id, shown - app) }
    assertThrows(ChangedMeanwhileException::class.java) { store.delete(id, shown + (own to "0")) }
    assertEquals(2, store.read(id)!!.raws.size)
    ContactJson(store).delete(id, """{"versions":{${shown.entries.joinToString { "\"${it.key}\":\"${it.value}\"" }}}}""")
    assertNull(store.read(id))
    assertEquals("Jun Park", displayName(contactOf(other)))
  }

  @Test fun leavesAContactThatOnlyAnAppKeeps() {
    val id = contactOf(raw("com.whatsapp", name("Nora", "W"), phone("4145550142")))
    assertThrows(NotEditableException::class.java) { store.delete(id, store.read(id)!!.versions()) }
  }

  @Test fun starsAndUnstars() {
    val raw = raw("com.google", name("Nora", "Whitfield"))
    val before = store.read(contactOf(raw))!!.raws.single().rows
    val star = { one(Contacts.CONTENT_URI, Contacts.STARRED, "_id = ?", contactOf(raw)) }
    store.star(contactOf(raw), true)
    assertEquals("1", star())
    store.star(contactOf(raw), false)
    assertEquals("0", star())
    assertEquals(before, store.read(contactOf(raw))!!.raws.single().rows)
    assertThrows(ChangedMeanwhileException::class.java) { store.star("999999999", true) }
  }

  @Test fun saysAMissingContactIsMissing() = assertNull(store.read("999999999"))

  @Test fun savesUpdatesAndDeletesNicknamesRelationsAndWebsites() {
    val raw = raw(null, name("Nora", "Whitfield"))
    val id = contactOf(raw)
    val before = store.read(id)!!
    store.save(
      id,
      before.versions(),
      listOf(
        Edit.Insert(raw, NICKNAME, mapOf("data1" to "Nor", "data2" to "1")),
        Edit.Insert(raw, RELATION, mapOf("data1" to "Walt", "data2" to "14")),
        Edit.Insert(raw, WEBSITE, mapOf("data1" to "https://nora.example", "data2" to "1")),
      ),
    )
    val saved = store.read(id)!!
    assertEquals("Nor", saved.row(NICKNAME).values["data1"])
    assertEquals("Walt", saved.row(RELATION).values["data1"])
    assertEquals("https://nora.example", saved.row(WEBSITE).values["data1"])
    store.save(
      id,
      saved.versions(),
      listOf(
        Edit.Update(saved.row(NICKNAME).id, mapOf("data1" to "Nori")),
        Edit.Delete(saved.row(RELATION).id),
        Edit.Delete(saved.row(WEBSITE).id),
      ),
    )
    val after = store.read(id)!!
    assertEquals("Nori", after.row(NICKNAME).values["data1"])
    assertFalse(after.raws.single().rows.any { it.mime == RELATION || it.mime == WEBSITE })
  }

  @Test fun setsDeletesAndCreatesContactPhotos() {
    val bitmap = Bitmap.createBitmap(32, 32, Bitmap.Config.ARGB_8888)
    val bytes = ByteArrayOutputStream().use { stream ->
      bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)
      stream.toByteArray()
    }
    bitmap.recycle()
    val file = File(context.cacheDir, "test-photo.png").apply { writeBytes(bytes) }
    try {
      val stagedUri = store.stagePhoto(Uri.fromFile(file))
      val raw = raw(null, name("Nora", "Whitfield"))
      val id = contactOf(raw)
      val before = store.read(id)!!
      store.save(id, before.versions(), listOf(Edit.SetPhoto(raw, null, stagedUri)))
      val withPhoto = store.read(id)!!
      val photoRow = withPhoto.row(PHOTO)
      assertTrue(photoRow.values.isEmpty())
      store.save(id, withPhoto.versions(), listOf(Edit.Delete(photoRow.id)))
      assertFalse(store.read(id)!!.raws.single().rows.any { it.mime == PHOTO })

      val createdId = ContactJson(store).create(
        """{"account":null,"rows":[{"op":"insert","raw":"","mime":"$NAME","values":{"data2":"Jun","data3":"Park"}},{"op":"set-photo","raw":"","uri":"$stagedUri"}]}"""
      )
      val created = store.read(createdId)!!
      made += created.raws.map { it.id }
      assertTrue(created.raws.single().rows.any { it.mime == PHOTO })
    } finally {
      file.delete()
    }
  }
}

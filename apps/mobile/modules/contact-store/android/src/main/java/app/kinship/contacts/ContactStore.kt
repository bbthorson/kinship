package app.kinship.contacts

import android.accounts.Account
import android.accounts.AccountManager
import android.content.ContentProviderOperation
import android.content.ContentResolver
import android.content.ContentValues
import android.content.Context
import android.content.OperationApplicationException
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
import android.provider.ContactsContract.AggregationExceptions
import android.provider.ContactsContract.CommonDataKinds
import android.provider.ContactsContract.Contacts
import android.provider.ContactsContract.Data
import android.provider.ContactsContract.RawContacts
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID

/** The contact changed after it was read, or an entry is gone. Nothing was saved. */
class ChangedMeanwhileException : Exception("The contact changed after it was read")

/** The app that keeps this copy doesn't accept changes from other apps. Nothing was saved. */
class NotEditableException : Exception("This copy of the contact can't be changed")

/** One entry in Android's contacts data, such as a phone number. Values are the raw `data` columns. */
data class Row(val id: String, val mime: String, val canWrite: Boolean, val values: Map<String, String?>)

/** One account's copy of a person. Android shows several joined copies as one contact. */
data class RawContact(val id: String, val version: String, val accountType: String?, val accountName: String?, val canWrite: Boolean, val rows: List<Row>)

/** One of the contacts in a merge: its copies, and the entry that gives its name. */
data class Part(val raws: List<String>, val nameRow: String?)

data class StoredContact(val nameRawId: String?, val raws: List<RawContact>)

/** Which contacts have a copy in an account. */
data class Members(val type: String?, val name: String?, val label: String?, val contacts: List<String>)

data class StoreAccount(val type: String?, val name: String?, val label: String?, val contacts: Int)

sealed interface Edit {
  data class Update(val rowId: String, val values: Map<String, String?>) : Edit
  data class Insert(val rawId: String, val mime: String, val values: Map<String, String?>) : Edit
  data class Delete(val rowId: String) : Edit
  data class SetPhoto(val rawId: String, val rowId: String?, val uri: String, val superPrimary: Boolean = false) : Edit
}

/**
 * Reads and writes one contact entry by entry. Every change to a contact is one
 * batch: all of it is saved, or none of it.
 */
class ContactStore(private val context: Context) {
  private val resolver: ContentResolver = context.contentResolver

  fun read(contactId: String): StoredContact? {
    val nameRawId = query(Contacts.CONTENT_URI, arrayOf(Contacts.NAME_RAW_CONTACT_ID), "${Contacts._ID} = ?", arrayOf(contactId)) { it.getString(0) }
    if (nameRawId.isEmpty()) return null
    val ids = query(RawContacts.CONTENT_URI, arrayOf(RawContacts._ID), "${RawContacts.CONTACT_ID} = ? AND ${RawContacts.DELETED} = 0", arrayOf(contactId)) { it.getString(0) }
    return StoredContact(nameRawId.first(), ids.mapNotNull(::readRaw))
  }

  private fun readRaw(rawId: String): RawContact? {
    val columns = arrayOf(RawContacts.VERSION, RawContacts.ACCOUNT_TYPE, RawContacts.ACCOUNT_NAME)
    // The version is read first, so a change while the entries are read is caught when saving.
    val raw = query(RawContacts.CONTENT_URI, columns, "${RawContacts._ID} = ?", arrayOf(rawId)) { Triple(it.getString(0), it.getString(1), it.getString(2)) }.firstOrNull() ?: return null
    val canWrite = accepts(raw.second)
    val rows = query(
      Data.CONTENT_URI,
      arrayOf(Data._ID, Data.MIMETYPE) + DATA_COLUMNS + arrayOf(CommonDataKinds.Photo.PHOTO_FILE_ID, CommonDataKinds.Photo.PHOTO),
      "${Data.RAW_CONTACT_ID} = ? AND ${Data.MIMETYPE} IN (${MIMES.joinToString { "?" }})",
      arrayOf(rawId) + MIMES,
      Data._ID
    ) { c ->
      val id = c.getString(0)
      val mime = c.getString(1)
      if (mime == CommonDataKinds.Photo.CONTENT_ITEM_TYPE) {
        val hasPhoto = c.textOrNull(2 + DATA_COLUMNS.size) != null || c.getType(3 + DATA_COLUMNS.size) != Cursor.FIELD_TYPE_NULL
        if (hasPhoto) Row(id, mime, canWrite, emptyMap()) else null
      } else {
        Row(id, mime, canWrite, DATA_COLUMNS.withIndex().associate { (i, name) -> name to c.textOrNull(2 + i) })
      }
    }.filterNotNull()
    return RawContact(rawId, raw.first, raw.second, raw.third, canWrite, rows)
  }

  /** Decodes and scales a picked image into app cache so it stays readable after picker permissions expire. */
  fun stagePhoto(uri: Uri): String {
    val bytes = decodePhoto(uri)
    val dir = File(context.cacheDir, PHOTO_CACHE_DIR).apply { mkdirs() }
    val files = dir.listFiles()?.sortedBy { it.lastModified() }.orEmpty()
    if (files.size >= MAX_CACHED_PHOTOS) files.take(files.size - MAX_CACHED_PHOTOS + 1).forEach { it.delete() }
    val out = File(dir, "${UUID.randomUUID()}.jpg")
    out.writeBytes(bytes)
    return Uri.fromFile(out).toString()
  }

  private fun decodePhoto(uri: Uri): ByteArray {
    val maxDim = maxDisplayPhotoDim()
    val localFile = when (uri.scheme) {
      "file" -> {
        val path = requireNotNull(uri.path) { "Missing photo path" }
        val file = File(path).canonicalFile
        require(file.path.startsWith(context.cacheDir.canonicalFile.path + File.separator)) { "Unsupported photo path" }
        file
      }
      "content" -> null
      else -> throw IllegalArgumentException("Unsupported photo URI")
    }
    val bitmap = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val source = if (localFile != null) ImageDecoder.createSource(localFile) else ImageDecoder.createSource(resolver, uri)
      ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val longest = maxOf(info.size.width, info.size.height)
        if (longest > maxDim) {
          val ratio = maxDim.toFloat() / longest
          decoder.setTargetSize(maxOf(1, (info.size.width * ratio).toInt()), maxOf(1, (info.size.height * ratio).toInt()))
        }
      }
    } else {
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
      val longest = maxOf(bounds.outWidth, bounds.outHeight)
      require(longest > 0) { "Unreadable photo" }
      var sample = 1
      while (longest / (sample * 2) >= maxDim) sample *= 2
      val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) }
        ?: throw IllegalArgumentException("Unreadable photo")
      val longestDecoded = maxOf(decoded.width, decoded.height)
      if (longestDecoded > maxDim) {
        val ratio = maxDim.toFloat() / longestDecoded
        val scaled = Bitmap.createScaledBitmap(decoded, maxOf(1, (decoded.width * ratio).toInt()), maxOf(1, (decoded.height * ratio).toInt()), true)
        if (scaled !== decoded) decoded.recycle()
        scaled
      } else decoded
    }
    val bytes = try {
      ByteArrayOutputStream().use { stream ->
        bitmap.compress(Bitmap.CompressFormat.JPEG, 85, stream)
        stream.toByteArray()
      }
    } finally {
      bitmap.recycle()
    }
    require(bytes.isNotEmpty()) { "Empty photo" }
    return bytes
  }

  private fun maxDisplayPhotoDim(): Int = runCatching {
    query(ContactsContract.DisplayPhoto.CONTENT_MAX_DIMENSIONS_URI, arrayOf(ContactsContract.DisplayPhoto.DISPLAY_MAX_DIM), null, null) { it.getInt(0) }
      .firstOrNull()
      ?.takeIf { it > 0 }
  }.getOrNull()?.coerceIn(256, MAX_PHOTO_DIM) ?: FALLBACK_PHOTO_DIM

  /** Returns the id the contact has afterwards: a new name can make Android join or part copies. */
  fun save(contactId: String, versions: Map<String, String>, edits: List<Edit>): String {
    val stored = read(contactId) ?: throw ChangedMeanwhileException()
    val raws = stored.raws.associateBy { it.id }
    val rows = stored.raws.flatMap { raw -> raw.rows.map { it.id to (raw to it) } }.toMap()
    val ops = ArrayList<ContentProviderOperation>()
    versions.forEach { (rawId, version) -> ops += unchanged(rawId, version) }
    val touched = mutableListOf<String>()
    for (edit in edits) {
      val (raw, row) = when (edit) {
        is Edit.Insert -> (raws[edit.rawId] ?: throw ChangedMeanwhileException()) to null
        is Edit.Update -> rows[edit.rowId] ?: throw ChangedMeanwhileException()
        is Edit.Delete -> rows[edit.rowId] ?: throw ChangedMeanwhileException()
        is Edit.SetPhoto -> {
          val target = raws[edit.rawId] ?: throw ChangedMeanwhileException()
          val existing = edit.rowId?.let { id ->
            rows[id]?.takeIf { it.first.id == target.id && it.second.mime == CommonDataKinds.Photo.CONTENT_ITEM_TYPE }?.second
              ?: throw ChangedMeanwhileException()
          }
          target to existing
        }
      }
      if (!raw.canWrite || row?.canWrite == false) throw NotEditableException()
      require(raw.id in versions) { "An edited copy has no version" }
      touched += raw.id
      ops += when (edit) {
        is Edit.Insert -> insert(edit.mime, edit.values).withValue(Data.RAW_CONTACT_ID, raw.id)
        is Edit.Update -> onRow(ContentProviderOperation.newUpdate(Data.CONTENT_URI), edit.rowId, raw.id).also { op -> checked(edit.values).forEach { (k, v) -> op.withValue(k, v) } }
        is Edit.Delete -> onRow(ContentProviderOperation.newDelete(Data.CONTENT_URI), edit.rowId, raw.id)
        is Edit.SetPhoto -> {
          val bytes = decodePhoto(Uri.parse(edit.uri))
          val op = if (edit.rowId != null) {
            onRow(ContentProviderOperation.newUpdate(Data.CONTENT_URI), edit.rowId, raw.id)
              .withValue(CommonDataKinds.Photo.PHOTO, bytes)
          } else {
            ContentProviderOperation.newInsert(Data.CONTENT_URI)
              .withValue(Data.RAW_CONTACT_ID, raw.id)
              .withValue(Data.MIMETYPE, CommonDataKinds.Photo.CONTENT_ITEM_TYPE)
              .withValue(CommonDataKinds.Photo.PHOTO, bytes)
          }
          if (edit.superPrimary) {
            op.withValue(Data.IS_SUPER_PRIMARY, 1).withValue(Data.IS_PRIMARY, 1)
          }
          op
        }
      }.build()
    }
    if (touched.isEmpty()) return contactId
    applyAll(ops)
    return contactOf(touched.first()) ?: contactId
  }

  private fun unchanged(rawId: String, version: String) = ContentProviderOperation.newAssertQuery(RawContacts.CONTENT_URI)
    .withSelection("${RawContacts._ID} = ? AND ${RawContacts.VERSION} = ? AND ${RawContacts.DELETED} = 0", arrayOf(rawId, version))
    .withExpectedCount(1).build()

  /**
   * Deletes a contact with all its copies, but only if it's still exactly what
   * was shown: the same copies, none of them changed since.
   */
  fun delete(contactId: String, versions: Map<String, String>) {
    val raws = read(contactId)?.raws ?: throw ChangedMeanwhileException()
    if (raws.map { it.id }.toSet() != versions.keys) throw ChangedMeanwhileException()
    if (raws.none { it.canWrite }) throw NotEditableException()
    val ops = ArrayList(versions.map { (rawId, version) -> unchanged(rawId, version) })
    raws.forEach { ops += ContentProviderOperation.newDelete(RawContacts.CONTENT_URI).withSelection("${RawContacts._ID} = ?", arrayOf(it.id)).withExpectedCount(1).build() }
    applyAll(ops)
  }

  /** Android's own star, so every contacts app shows it. */
  fun star(contactId: String, starred: Boolean) {
    val changed = resolver.update(Contacts.CONTENT_URI, ContentValues().apply { put(Contacts.STARRED, if (starred) 1 else 0) }, "${Contacts._ID} = ?", arrayOf(contactId))
    if (changed != 1) throw ChangedMeanwhileException()
  }

  /** `account` is null to let Android choose. */
  fun create(account: Account?, rows: List<Edit>): String {
    require(rows.isNotEmpty()) { "A contact needs something in it" }
    val ops = ArrayList<ContentProviderOperation>()
    ops += ContentProviderOperation.newInsert(RawContacts.CONTENT_URI)
      .withValue(RawContacts.ACCOUNT_TYPE, account?.type).withValue(RawContacts.ACCOUNT_NAME, account?.name).build()
    rows.forEach { edit ->
      ops += when (edit) {
        is Edit.Insert -> insert(edit.mime, edit.values).withValueBackReference(Data.RAW_CONTACT_ID, 0).build()
        is Edit.SetPhoto -> ContentProviderOperation.newInsert(Data.CONTENT_URI)
          .withValueBackReference(Data.RAW_CONTACT_ID, 0)
          .withValue(Data.MIMETYPE, CommonDataKinds.Photo.CONTENT_ITEM_TYPE)
          .withValue(CommonDataKinds.Photo.PHOTO, decodePhoto(Uri.parse(edit.uri)))
          .build()
        else -> throw IllegalArgumentException("New contacts only accept inserts")
      }
    }
    val rawId = applyAll(ops).first().uri?.lastPathSegment ?: throw IllegalStateException("Android returned no contact")
    return contactOf(rawId) ?: throw IllegalStateException("Android returned no contact")
  }

  /**
   * Shows several contacts as one, under the name in `nameRow`. Nothing is
   * deleted or rewritten: Android only notes that they belong together.
   */
  fun join(parts: List<Part>, nameRow: String?): String {
    val raws = parts.flatMap { it.raws }
    require(parts.size >= 2 && parts.all { it.raws.isNotEmpty() } && raws.size == raws.toSet().size) { "A merge needs different contacts" }
    require(raws.size <= MAX_COPIES) { "Too many copies to merge" }
    if (existing(raws).size != raws.size) throw ChangedMeanwhileException()
    val pairs = raws.flatMapIndexed { i, a -> raws.drop(i + 1).map { a to it } }
    applyAll(ArrayList(pairs.map { (a, b) -> relate(a, b, AggregationExceptions.TYPE_KEEP_TOGETHER) }))
    try {
      check(raws.map(::contactOf).toSet().size == 1) { "Android didn't join the contacts" }
      nameRow?.let(::showName)
    } catch (e: Exception) {
      separate(parts)
      throw e
    }
    return contactOf(raws.first()) ?: throw ChangedMeanwhileException()
  }

  /** Undoes a join. Returns the contact each part is now, or null for one that's gone. */
  fun separate(parts: List<Part>): List<String?> {
    val left = existing(parts.flatMap { it.raws })
    val now = parts.map { p -> p.raws.filter { it in left } }
    val ops = now.flatMapIndexed { i, part -> now.drop(i + 1).flatten().flatMap { b -> part.map { a -> relate(a, b, AggregationExceptions.TYPE_KEEP_SEPARATE) } } }
    if (ops.isNotEmpty()) applyAll(ArrayList(ops))
    parts.forEach { p -> if (p.raws.size > 1) p.nameRow?.let(::showName) }
    return now.map { it.firstOrNull()?.let(::contactOf) }
  }

  private fun relate(a: String, b: String, type: Int) = ContentProviderOperation.newUpdate(AggregationExceptions.CONTENT_URI)
    .withValue(AggregationExceptions.TYPE, type).withValue(AggregationExceptions.RAW_CONTACT_ID1, a).withValue(AggregationExceptions.RAW_CONTACT_ID2, b).build()

  private fun existing(raws: List<String>): Set<String> = if (raws.isEmpty()) emptySet() else
    query(RawContacts.CONTENT_URI, arrayOf(RawContacts._ID), "${RawContacts._ID} IN (${raws.joinToString { "?" }}) AND ${RawContacts.DELETED} = 0", raws.toTypedArray()) { it.getString(0) }.toSet()

  /** Makes this the name Android shows, if it's still there and its copy may be changed. */
  private fun showName(rowId: String) {
    val raw = query(Data.CONTENT_URI, arrayOf(Data.RAW_CONTACT_ID, RawContacts.ACCOUNT_TYPE), "${Data._ID} = ? AND ${Data.MIMETYPE} = ?", arrayOf(rowId, CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE)) { it.getString(0) to it.getString(1) }.firstOrNull()
    if (raw == null || !accepts(raw.second)) return
    applyAll(arrayListOf(onRow(ContentProviderOperation.newUpdate(Data.CONTENT_URI), rowId, raw.first).withValue(Data.IS_SUPER_PRIMARY, 1).build()))
  }

  /** Where Android says new contacts go, or null when nobody has chosen. */
  fun defaultAccount(): StoreAccount? {
    if (Build.VERSION.SDK_INT >= 36) {
      val chosen = RawContacts.DefaultAccount.getDefaultAccountForNewContacts(resolver)
      return when (chosen.state) {
        RawContacts.DefaultAccount.DefaultAccountAndState.DEFAULT_ACCOUNT_STATE_NOT_SET -> null
        RawContacts.DefaultAccount.DefaultAccountAndState.DEFAULT_ACCOUNT_STATE_LOCAL -> StoreAccount(localType(), localName(), null, 0)
        else -> chosen.account?.let { StoreAccount(it.type, it.name, labelOf(it.type), 0) }
      }
    }
    if (Build.VERSION.SDK_INT >= 33) {
      @Suppress("DEPRECATION")
      return ContactsContract.Settings.getDefaultAccount(resolver)?.let { StoreAccount(it.type, it.name, labelOf(it.type), 0) }
    }
    return null
  }

  /** Accounts that already hold contacts and accept new ones, fullest first. */
  fun accounts(): List<StoreAccount> =
    query(RawContacts.CONTENT_URI, arrayOf(RawContacts.ACCOUNT_TYPE, RawContacts.ACCOUNT_NAME), "${RawContacts.DELETED} = 0", emptyArray()) { it.getString(0) to it.getString(1) }
      .groupingBy { it }.eachCount()
      .filterKeys { (type, _) -> accepts(type) }
      .map { (account, count) -> StoreAccount(account.first, account.second, labelOf(account.first), count) }
      .sortedByDescending { it.contacts }

  /** Who is saved in each of those accounts, so some can be hidden. */
  fun members(): List<Members> =
    query(RawContacts.CONTENT_URI, arrayOf(RawContacts.ACCOUNT_TYPE, RawContacts.ACCOUNT_NAME, RawContacts.CONTACT_ID), "${RawContacts.DELETED} = 0 AND ${RawContacts.CONTACT_ID} IS NOT NULL", emptyArray()) { (it.getString(0) to it.getString(1)) to it.getString(2) }
      .groupBy({ it.first }, { it.second })
      .filterKeys { (type, _) -> accepts(type) }
      .map { (account, ids) -> Members(account.first, account.second, labelOf(account.first), ids.distinct()) }

  /** Copies kept by apps such as WhatsApp look editable, but the app would undo the change. */
  private fun accepts(type: String?): Boolean {
    if (type == null || type == localType()) return true
    if (type in MESSENGERS || type in simTypes) return false
    val adapters = ContentResolver.getSyncAdapterTypes().filter { it.authority == ContactsContract.AUTHORITY && it.accountType == type }
    // The phone maker's own on-device account has no sync adapter at all.
    return adapters.isEmpty() || adapters.any { it.supportsUploading() }
  }

  private val simTypes: Set<String> by lazy {
    val known = setOf("vnd.sec.contact.sim", "vnd.sec.contact.sim2", "com.android.sim", "com.android.contacts.sim")
    if (Build.VERSION.SDK_INT < 31) known
    else known + runCatching { ContactsContract.SimContacts.getSimAccounts(resolver).map { it.accountType } }.getOrDefault(emptyList())
  }

  private fun localType(): String? = if (Build.VERSION.SDK_INT >= 30) RawContacts.getLocalAccountType(context) else null
  private fun localName(): String? = if (Build.VERSION.SDK_INT >= 30) RawContacts.getLocalAccountName(context) else null

  /** An account's name for people, such as "Google". */
  private fun labelOf(type: String?): String? = runCatching {
    AccountManager.get(context).authenticatorTypes.firstOrNull { it.type == type }?.let { context.packageManager.getText(it.packageName, it.labelId, null)?.toString() }
  }.getOrNull()

  private fun contactOf(rawId: String): String? =
    query(RawContacts.CONTENT_URI, arrayOf(RawContacts.CONTACT_ID), "${RawContacts._ID} = ?", arrayOf(rawId)) { it.getString(0) }.firstOrNull()

  private fun insert(mime: String, values: Map<String, String?>): ContentProviderOperation.Builder {
    require(mime in MIMES) { "Unknown kind of entry" }
    val op = ContentProviderOperation.newInsert(Data.CONTENT_URI).withValue(Data.MIMETYPE, mime)
    checked(values).forEach { (k, v) -> op.withValue(k, v) }
    return op
  }

  private fun onRow(op: ContentProviderOperation.Builder, rowId: String, rawId: String) =
    op.withSelection("${Data._ID} = ? AND ${Data.RAW_CONTACT_ID} = ?", arrayOf(rowId, rawId)).withExpectedCount(1)

  private fun checked(values: Map<String, String?>): Map<String, String?> {
    require(values.isNotEmpty() && values.keys.all { it in DATA_COLUMNS || it == Data.IS_SUPER_PRIMARY || it == Data.IS_PRIMARY }) { "Unknown column" }
    return values
  }

  private fun applyAll(ops: ArrayList<ContentProviderOperation>) = try {
    resolver.applyBatch(ContactsContract.AUTHORITY, ops)
  } catch (_: OperationApplicationException) {
    throw ChangedMeanwhileException()
  }

  private fun <T> query(uri: Uri, columns: Array<String>, where: String?, args: Array<String>?, order: String? = null, read: (Cursor) -> T): List<T> {
    val cursor = resolver.query(uri, columns, where, args, order) ?: throw IllegalStateException("Android returned no contacts")
    return cursor.use { c -> buildList { while (c.moveToNext()) add(read(c)) } }
  }

  private fun Cursor.textOrNull(i: Int): String? = if (getType(i) == Cursor.FIELD_TYPE_BLOB) null else getString(i)

  private companion object {
    /** Every pair is one step, and Android takes at most 500 in a batch. */
    const val MAX_COPIES = 30
    const val FALLBACK_PHOTO_DIM = 720
    const val MAX_PHOTO_DIM = 1024
    const val PHOTO_CACHE_DIR = "picked-photos"
    const val MAX_CACHED_PHOTOS = 8
    val DATA_COLUMNS = Array(10) { "data${it + 1}" }
    val MIMES = arrayOf(
      CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE,
      CommonDataKinds.Organization.CONTENT_ITEM_TYPE,
      CommonDataKinds.Phone.CONTENT_ITEM_TYPE,
      CommonDataKinds.Email.CONTENT_ITEM_TYPE,
      CommonDataKinds.StructuredPostal.CONTENT_ITEM_TYPE,
      CommonDataKinds.Event.CONTENT_ITEM_TYPE,
      CommonDataKinds.Note.CONTENT_ITEM_TYPE,
      CommonDataKinds.Nickname.CONTENT_ITEM_TYPE,
      CommonDataKinds.Relation.CONTENT_ITEM_TYPE,
      CommonDataKinds.Website.CONTENT_ITEM_TYPE,
      CommonDataKinds.Photo.CONTENT_ITEM_TYPE
    )
    val MESSENGERS = setOf("com.whatsapp", "com.whatsapp.w4b", "org.thoughtcrime.securesms", "org.telegram.messenger", "com.viber.voip", "com.google.android.apps.tachyon")
  }
}

package app.kinship.contacts

import android.accounts.Account
import android.accounts.AccountManager
import android.content.ContentProviderOperation
import android.content.ContentResolver
import android.content.Context
import android.content.OperationApplicationException
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds
import android.provider.ContactsContract.Contacts
import android.provider.ContactsContract.Data
import android.provider.ContactsContract.RawContacts

/** The contact changed after it was read, or an entry is gone. Nothing was saved. */
class ChangedMeanwhileException : Exception("The contact changed after it was read")

/** The app that keeps this copy doesn't accept changes from other apps. Nothing was saved. */
class NotEditableException : Exception("This copy of the contact can't be changed")

/** One entry in Android's contacts data, such as a phone number. Values are the raw `data` columns. */
data class Row(val id: String, val mime: String, val canWrite: Boolean, val values: Map<String, String?>)

/** One account's copy of a person. Android shows several joined copies as one contact. */
data class RawContact(val id: String, val version: String, val accountType: String?, val accountName: String?, val canWrite: Boolean, val rows: List<Row>)

data class StoredContact(val nameRawId: String?, val raws: List<RawContact>)

data class StoreAccount(val type: String?, val name: String?, val label: String?, val contacts: Int)

sealed interface Edit {
  data class Update(val rowId: String, val values: Map<String, String?>) : Edit
  data class Insert(val rawId: String, val mime: String, val values: Map<String, String?>) : Edit
  data class Delete(val rowId: String) : Edit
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
      arrayOf(Data._ID, Data.MIMETYPE) + DATA_COLUMNS,
      "${Data.RAW_CONTACT_ID} = ? AND ${Data.MIMETYPE} IN (${MIMES.joinToString { "?" }})",
      arrayOf(rawId) + MIMES,
      Data._ID
    ) { c -> Row(c.getString(0), c.getString(1), canWrite, DATA_COLUMNS.withIndex().associate { (i, name) -> name to c.textOrNull(2 + i) }) }
    return RawContact(rawId, raw.first, raw.second, raw.third, canWrite, rows)
  }

  /** Returns the id the contact has afterwards: a new name can make Android join or part copies. */
  fun save(contactId: String, versions: Map<String, String>, edits: List<Edit>): String {
    val stored = read(contactId) ?: throw ChangedMeanwhileException()
    val raws = stored.raws.associateBy { it.id }
    val rows = stored.raws.flatMap { raw -> raw.rows.map { it.id to (raw to it) } }.toMap()
    val ops = ArrayList<ContentProviderOperation>()
    for ((rawId, version) in versions) {
      ops += ContentProviderOperation.newAssertQuery(RawContacts.CONTENT_URI)
        .withSelection("${RawContacts._ID} = ? AND ${RawContacts.VERSION} = ? AND ${RawContacts.DELETED} = 0", arrayOf(rawId, version))
        .withExpectedCount(1).build()
    }
    val touched = mutableListOf<String>()
    for (edit in edits) {
      val (raw, row) = when (edit) {
        is Edit.Insert -> (raws[edit.rawId] ?: throw ChangedMeanwhileException()) to null
        is Edit.Update -> rows[edit.rowId] ?: throw ChangedMeanwhileException()
        is Edit.Delete -> rows[edit.rowId] ?: throw ChangedMeanwhileException()
      }
      if (!raw.canWrite || row?.canWrite == false) throw NotEditableException()
      require(raw.id in versions) { "An edited copy has no version" }
      touched += raw.id
      ops += when (edit) {
        is Edit.Insert -> insert(edit.mime, edit.values).withValue(Data.RAW_CONTACT_ID, raw.id)
        is Edit.Update -> onRow(ContentProviderOperation.newUpdate(Data.CONTENT_URI), edit.rowId, raw.id).also { op -> checked(edit.values).forEach { (k, v) -> op.withValue(k, v) } }
        is Edit.Delete -> onRow(ContentProviderOperation.newDelete(Data.CONTENT_URI), edit.rowId, raw.id)
      }.build()
    }
    if (touched.isEmpty()) return contactId
    applyAll(ops)
    return contactOf(touched.first()) ?: contactId
  }

  /** `account` is null to let Android choose. */
  fun create(account: Account?, rows: List<Edit.Insert>): String {
    require(rows.isNotEmpty()) { "A contact needs something in it" }
    val ops = ArrayList<ContentProviderOperation>()
    ops += ContentProviderOperation.newInsert(RawContacts.CONTENT_URI)
      .withValue(RawContacts.ACCOUNT_TYPE, account?.type).withValue(RawContacts.ACCOUNT_NAME, account?.name).build()
    rows.forEach { ops += insert(it.mime, it.values).withValueBackReference(Data.RAW_CONTACT_ID, 0).build() }
    val rawId = applyAll(ops).first().uri?.lastPathSegment ?: throw IllegalStateException("Android returned no contact")
    return contactOf(rawId) ?: throw IllegalStateException("Android returned no contact")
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

  private fun <T> query(uri: Uri, columns: Array<String>, where: String, args: Array<String>, order: String? = null, read: (Cursor) -> T): List<T> {
    val cursor = resolver.query(uri, columns, where, args, order) ?: throw IllegalStateException("Android returned no contacts")
    return cursor.use { c -> buildList { while (c.moveToNext()) add(read(c)) } }
  }

  private fun Cursor.textOrNull(i: Int): String? = if (getType(i) == Cursor.FIELD_TYPE_BLOB) null else getString(i)

  private companion object {
    val DATA_COLUMNS = Array(10) { "data${it + 1}" }
    val MIMES = arrayOf(
      CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE,
      CommonDataKinds.Organization.CONTENT_ITEM_TYPE,
      CommonDataKinds.Phone.CONTENT_ITEM_TYPE,
      CommonDataKinds.Email.CONTENT_ITEM_TYPE,
      CommonDataKinds.StructuredPostal.CONTENT_ITEM_TYPE,
      CommonDataKinds.Event.CONTENT_ITEM_TYPE,
      CommonDataKinds.Note.CONTENT_ITEM_TYPE
    )
    val MESSENGERS = setOf("com.whatsapp", "com.whatsapp.w4b", "org.thoughtcrime.securesms", "org.telegram.messenger", "com.viber.voip", "com.google.android.apps.tachyon")
  }
}

package app.kinship.contacts

import android.accounts.Account
import org.json.JSONArray
import org.json.JSONObject

/**
 * The store with JSON in and out, so what crosses to JavaScript is only text.
 * What it returns is checked again there (`src/contacts/stored.ts`).
 */
class ContactJson(private val store: ContactStore) {
  fun read(contactId: String): String? = store.read(contactId)?.let { contact ->
    obj(
      "nameRawId" to contact.nameRawId,
      "raws" to contact.raws.map { raw ->
        obj(
          "id" to raw.id, "version" to raw.version, "accountType" to raw.accountType, "accountName" to raw.accountName, "canWrite" to raw.canWrite,
          "rows" to raw.rows.map { obj("id" to it.id, "mime" to it.mime, "canWrite" to it.canWrite, "values" to obj(*it.values.toList().toTypedArray())) }
        )
      }
    ).toString()
  }

  fun save(contactId: String, plan: String): String {
    val json = JSONObject(plan)
    return store.save(contactId, versions(json), json.getJSONArray("edits").objects().map(::toEdit))
  }

  fun delete(contactId: String, plan: String) = store.delete(contactId, versions(JSONObject(plan)))

  fun star(contactId: String, starred: Boolean) = store.star(contactId, starred)

  private fun versions(json: JSONObject): Map<String, String> = json.getJSONObject("versions").let { v -> v.keys().asSequence().associateWith { v.getString(it) } }

  fun create(plan: String): String {
    val json = JSONObject(plan)
    val account = json.optJSONObject("account")?.let { Account(it.getString("name"), it.getString("type")) }
    return store.create(account, json.getJSONArray("rows").objects().map(::toEdit))
  }

  fun join(plan: String): String {
    val json = JSONObject(plan)
    return store.join(json.parts(), json.text("nameRow"))
  }

  /** Returns the contact ids as a JSON list, with null for one that's gone. */
  fun separate(plan: String): String = JSONArray(store.separate(JSONObject(plan).parts()).map { it ?: JSONObject.NULL }).toString()

  private fun JSONObject.parts(): List<Part> = getJSONArray("parts").objects().map { p -> Part(p.getJSONArray("raws").let { r -> List(r.length(), r::getString) }, p.text("nameRow")) }
  private fun JSONObject.text(key: String): String? = if (isNull(key)) null else getString(key)

  fun accounts(): String = obj("default" to store.defaultAccount()?.let(::toJson), "all" to store.accounts().map(::toJson)).toString()

  fun members(): String = JSONArray(store.members().map { obj("type" to it.type, "name" to it.name, "label" to it.label, "contacts" to it.contacts) }).toString()

  private fun toEdit(e: JSONObject): Edit = when (e.getString("op")) {
    "update" -> Edit.Update(e.getString("row"), values(e))
    "insert" -> Edit.Insert(e.getString("raw"), e.getString("mime"), values(e))
    "delete" -> Edit.Delete(e.getString("row"))
    "set-photo" -> Edit.SetPhoto(
      e.getString("raw"),
      if (e.has("row") && !e.isNull("row")) e.getString("row") else null,
      e.getString("uri"),
      e.optBoolean("superPrimary", false)
    )
    else -> throw IllegalArgumentException("Unknown edit")
  }

  private fun values(e: JSONObject): Map<String, String?> = e.getJSONObject("values").let { v -> v.keys().asSequence().associateWith { if (v.isNull(it)) null else v.getString(it) } }
  private fun toJson(a: StoreAccount) = obj("type" to a.type, "name" to a.name, "label" to a.label, "contacts" to a.contacts)
  private fun JSONArray.objects(): List<JSONObject> = List(length(), ::getJSONObject)
  private fun obj(vararg entries: Pair<String, Any?>) = JSONObject().apply { entries.forEach { (k, v) -> put(k, if (v is List<*>) JSONArray(v) else v ?: JSONObject.NULL) } }
}
